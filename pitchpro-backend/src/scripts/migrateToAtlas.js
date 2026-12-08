// One-way migration into an empty Atlas database; the local database is never modified.
const path = require('path');
const fs = require('fs/promises');
const { MongoClient } = require('mongodb');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env.migration'), override: true, quiet: true });
const { storeImage } = require('../services/imageStorage');

async function main() {
  const sourceUri = process.env.MONGODB_URI;
  const targetUri = process.env.ATLAS_MONGODB_URI;
  if (!sourceUri || !/^mongodb:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?[/?]/i.test(sourceUri)) throw new Error('MONGODB_URI phải trỏ tới MongoDB trên máy hiện tại.');
  if (!targetUri || !targetUri.startsWith('mongodb+srv://')) throw new Error('ATLAS_MONGODB_URI phải là chuỗi kết nối Atlas mongodb+srv.');
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) throw new Error('Cần cấu hình Cloudinary trong .env.migration để chuyển ảnh.');
  process.env.NODE_ENV = 'production';
  const source = new MongoClient(sourceUri);
  const target = new MongoClient(targetUri);
  try {
    await source.connect();
    await target.connect();
    const from = source.db();
    const to = target.db();
    if (!from.databaseName || !to.databaseName || to.databaseName === 'test' || to.databaseName === 'admin') throw new Error('Hãy chỉ định tên database đích trong URI Atlas.');
    const existing = await to.listCollections({}, { nameOnly: true }).toArray();
    if (existing.some((item) => !item.name.startsWith('system.'))) throw new Error('Database Atlas không trống; dừng để tránh ghi đè.');
    const collections = (await from.listCollections({}, { nameOnly: true }).toArray()).filter((c) => !c.name.startsWith('system.') && c.name !== 'refreshsessions');
    const uploaded = new Map();
    async function migrateImage(doc, field, publicIdField, kind) {
      const url = doc[field];
      if (typeof url !== 'string' || !url.startsWith(`/uploads/${kind}/`)) return;
      const filename = url.slice(`/uploads/${kind}/`.length);
      if (!filename || path.basename(filename) !== filename) throw new Error('Đường dẫn ảnh cục bộ không hợp lệ.');
      if (!uploaded.has(url)) {
        const buffer = await fs.readFile(path.join(__dirname, '..', '..', 'uploads', kind, filename));
        uploaded.set(url, await storeImage(buffer, kind));
      }
      const image = uploaded.get(url);
      doc[field] = image.url;
      doc[publicIdField] = image.publicId;
    }
    for (const { name } of collections) {
      const oldCollection = from.collection(name);
      const newCollection = to.collection(name);
      await to.createCollection(name);
      let batch = [];
      let count = 0;
      for await (const doc of oldCollection.find()) {
        if (name === 'players') await migrateImage(doc, 'avatarUrl', 'avatarPublicId', 'avatars');
        if (name === 'teams') await migrateImage(doc, 'logoUrl', 'logoPublicId', 'logos');
        batch.push(doc);
        if (batch.length === 250) { await newCollection.insertMany(batch); count += batch.length; batch = []; }
      }
      if (batch.length) { await newCollection.insertMany(batch); count += batch.length; }
      const indexes = await oldCollection.indexes();
      for (const index of indexes) {
        if (index.name === '_id_') continue;
        const { key, v, ns, ...options } = index;
        await newCollection.createIndex(key, options);
      }
      console.log(`${name}: ${count} bản ghi`);
    }
    console.log('Chuyển dữ liệu hoàn tất. Các phiên đăng nhập cũ không được chuyển.');
  } finally {
    await Promise.allSettled([source.close(), target.close()]);
  }
}
main().catch((error) => { console.error(`Chuyển dữ liệu thất bại: ${error.message}`); console.error('Nếu đã ghi một phần, hãy kiểm tra database Atlas trước khi thử lại.'); process.exitCode = 1; });
