const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');
const { v2: cloudinary } = require('cloudinary');

async function storeImage(buffer, kind) {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (process.env.NODE_ENV !== 'test' && CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET) {
    cloudinary.config({ cloud_name: CLOUDINARY_CLOUD_NAME, api_key: CLOUDINARY_API_KEY, api_secret: CLOUDINARY_API_SECRET, secure: true });
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({ folder: `pitchpro/${kind}`, resource_type: 'image' }, (error, data) => error ? reject(error) : resolve(data));
      stream.end(buffer);
    });
    return { url: result.secure_url, publicId: result.public_id, cleanup: () => cloudinary.uploader.destroy(result.public_id) };
  }
  if (process.env.NODE_ENV === 'production') {
    throw Object.assign(new Error('Chưa cấu hình Cloudinary để lưu ảnh.'), { status: 503, code: 'IMAGE_STORAGE_UNAVAILABLE' });
  }
  const directory = path.join(__dirname, '..', '..', 'uploads', kind);
  await fs.mkdir(directory, { recursive: true });
  const name = `${randomUUID()}.webp`;
  const filePath = path.join(directory, name);
  await fs.writeFile(filePath, buffer, { flag: 'wx' });
  return { url: `/uploads/${kind}/${name}`, publicId: null, cleanup: () => fs.unlink(filePath) };
}

module.exports = { storeImage };
