// Rebuild a missing local database only when all application collections are empty.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const { pathToFileURL } = require('url');
const path = require('path');
const { Team, Season, User, Player, SeasonRegistration, TacticTemplate, Match, Lineup, MatchEvent, PlayerMatchStat, TrainingSession, Attendance, Notification, AuditLog, PlayerRating, Suspension, RefreshSession, NotificationJob } = require('../models');

// Names, dates of birth and shirt numbers correspond to the 2019 King's Cup squad.
const roster = [
  ['Trần Nguyên Mạnh','1991-12-20','GK','RIGHT',1], ['Đặng Văn Lâm','1993-08-13','GK','RIGHT',23], ['Nguyễn Văn Toản','1999-11-26','GK','RIGHT',22],
  ['Đỗ Duy Mạnh','1996-09-29','CB','RIGHT',2], ['Quế Ngọc Hải','1993-05-15','CB','RIGHT',3], ['Bùi Tiến Dũng','1995-10-02','CB','LEFT',4], ['Đoàn Văn Hậu','1999-04-19','LB','LEFT',5], ['Trần Đình Trọng','1997-04-25','CB','RIGHT',21], ['Huỳnh Tấn Sinh','1998-04-06','CB','RIGHT',12],
  ['Nguyễn Phong Hồng Duy','1996-06-13','LW','LEFT',7], ['Lương Xuân Trường','1995-04-28','CM','RIGHT',6], ['Nguyễn Trọng Hoàng','1989-04-14','RM','RIGHT',8], ['Trần Văn Kiên','1996-05-13','RB','RIGHT',13], ['Nguyễn Tuấn Anh','1995-05-16','CM','RIGHT',14], ['Phạm Đức Huy','1995-01-20','CM','RIGHT',15], ['Đỗ Hùng Dũng','1993-09-08','CM','RIGHT',16], ['Vũ Văn Thanh','1996-04-14','RB','RIGHT',17], ['Trần Minh Vương','1995-03-28','AM','RIGHT',20],
  ['Nguyễn Văn Toàn','1996-04-12','RW','RIGHT',9], ['Nguyễn Công Phượng','1995-01-21','ST','RIGHT',10], ['Nguyễn Anh Đức','1985-10-24','ST','RIGHT',11], ['Hà Đức Chinh','1997-09-22','ST','RIGHT',18], ['Nguyễn Quang Hải','1997-04-12','AM','LEFT',19],
];

async function main() {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const models = [Team, Season, User, Player, SeasonRegistration, TacticTemplate, Match, Lineup, MatchEvent, PlayerMatchStat, TrainingSession, Attendance, Notification, AuditLog, PlayerRating, Suspension, RefreshSession, NotificationJob];
  const counts = await Promise.all(models.map((model) => model.countDocuments()));
  if (counts.some(Boolean)) throw new Error('Dữ liệu đã tồn tại; dừng để tránh ghi đè.');
  const seedPath = path.resolve(__dirname, '../../../pitchpro-frontend/src/data/seedData.js');
  const { INITIAL_TACTICS } = await import(pathToFileURL(seedPath).href);
  const session = await mongoose.startSession();
  const password = 'Abc12345678';
  const passwordHash = await User.hashPassword(password);
  try {
    await session.withTransaction(async () => {
      // Check again inside the transaction. No existing application data is deleted.
      for (const model of models) if (await model.exists({}).session(session)) throw new Error('Dữ liệu đã thay đổi; dừng để tránh ghi đè.');
      const create = async (Model, value) => (await Model.create([value], { session }))[0];
      const team = await create(Team, { name: 'PitchPro FC', timezone: 'Asia/Ho_Chi_Minh', defaultVenue: 'Sân vận động PitchPro' });
      const season = await create(Season, { teamId: team._id, name: 'Mùa giải 2026', startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-12-31T23:59:59.999Z', status: 'ACTIVE' });
      const admin = await create(User, { fullName: 'Quản trị viên', email: 'admin@pitchpro.local', passwordHash, role: 'ADMIN', systemRole: 'ADMIN', mustChangePassword: true });
      await create(User, { fullName: 'Lê Gia Anh Quân', email: 'kenleadmin@pitchpro.com', passwordHash, role: 'MANAGER', mustChangePassword: true });
      const byNumber = new Map();
      for (const [fullName, dob, position, preferredFoot, shirtNumber] of roster) {
        const player = await create(Player, { fullName, dob, nationality: 'Việt Nam', primaryPosition: position === 'RM' ? 'RW' : position, preferredFoot });
        await create(SeasonRegistration, { teamId: team._id, seasonId: season._id, playerId: player._id, shirtNumber, joinedOn: season.startDate, status: 'ACTIVE' });
        byNumber.set(shirtNumber, player);
      }
      for (const tactic of INITIAL_TACTICS) await create(TacticTemplate, { teamId: team._id, name: tactic.name, formation: tactic.formation, slots: tactic.slots, createdBy: admin._id });
      const positions = [[23,'GK',50,90],[5,'LB',16,72],[4,'CB',37,75],[3,'CB',63,75],[17,'RB',84,72],[6,'CM',30,48],[16,'CM',70,48],[19,'AM',50,36],[9,'RW',82,22],[10,'LW',18,22],[18,'ST',50,15]];
      const starters = positions.map(([n, position, x, y]) => ({ playerId: byNumber.get(n)._id, shirtNumber: n, position, x, y }));
      const substitutes = [1,14,20,11,15,2,7,13,21].map((n, benchSlot) => ({ playerId: byNumber.get(n)._id, shirtNumber: n, position: byNumber.get(n).primaryPosition, benchSlot }));
      const matchData = [
        { opponent:'Riverside FC', competition:'Giao hữu', scheduledAt:'2026-11-28T09:00:00Z', venue:'Sân PitchPro', venueType:'HOME', status:'COMPLETED', publicationState:'PUBLISHED', resultState:'CONFIRMED', scoreFor:3, scoreAgainst:1 },
        { opponent:'CLB Công An Hà Nội', competition:'Cúp Quốc Gia', scheduledAt:'2026-11-15T12:15:00Z', venue:'Sân vận động Thống Nhất', venueType:'HOME', status:'COMPLETED', publicationState:'PUBLISHED', resultState:'CONFIRMED', scoreFor:1, scoreAgainst:0 },
        { opponent:'Becamex Bình Dương', competition:'V-League 1', scheduledAt:'2026-11-26T10:00:00Z', venue:'Sân vận động Gò Đậu', venueType:'AWAY', status:'COMPLETED', publicationState:'PUBLISHED', resultState:'DRAFT', scoreFor:1, scoreAgainst:2 },
        { opponent:'Thể Công - Viettel', competition:'V-League 1', scheduledAt:'2026-12-06T12:15:00Z', venue:'Sân vận động Thống Nhất', venueType:'HOME', status:'SCHEDULED', publicationState:'PUBLISHED' },
        { opponent:'Hoàng Anh Gia Lai', competition:'Giao hữu', scheduledAt:'2026-12-12T10:00:00Z', venue:'Sân vận động Pleiku', venueType:'AWAY', status:'SCHEDULED', publicationState:'DRAFT' },
      ];
      const matches = [];
      for (const data of matchData) {
        const completed = data.status === 'COMPLETED';
        const match = await create(Match, { ...data, teamId:team._id, seasonId:season._id, ...(data.publicationState === 'PUBLISHED' ? {publishedAt:data.scheduledAt} : {}), ...(completed ? {actualDurationSeconds:5400} : {}), ...(data.resultState === 'CONFIRMED' ? {confirmedAt:data.scheduledAt, confirmedBy:admin._id} : {}) });
        matches.push(match);
        if (!completed) continue;
        await create(Lineup, { matchId:match._id, formation:'4-3-3', status:'PUBLISHED', starters, substitutes, publishedAt:match.scheduledAt, lockedAt:match.scheduledAt, eligibilitySnapshot:[...starters,...substitutes].map((p)=>({playerId:p.playerId, fitnessStatus:'FIT', isSuspended:false, isEligible:true})) });
        for (const [index, p] of starters.entries()) {
          const minutes = p.shirtNumber === 16 ? 65 : p.shirtNumber === 18 ? 75 : 90;
          const attempted = [27,48,48,48,48,61,45,61,34,34,29][index];
          const completedPasses = [20,37,39,40,42,48,34,50,28,25,25][index];
          await create(PlayerMatchStat, { matchId:match._id, playerId:p.playerId, started:true, played:true, minutesPlayed:minutes, passesCompleted:completedPasses, passesAttempted:attempted });
        }
        for (const [n, minutes, completedPasses, attempted] of [[14,25,8,11],[20,15,5,7]]) await create(PlayerMatchStat, { matchId:match._id, playerId:byNumber.get(n)._id, started:false, played:true, minutesPlayed:minutes, passesCompleted:completedPasses, passesAttempted:attempted });
        const events = data.opponent === 'Riverside FC' ? [['GOAL','TEAM',10,16,20],['GOAL','OPPONENT',null,null,25],['GOAL','TEAM',9,6,40],['GOAL','TEAM',19,10,60],['SUBSTITUTION','TEAM',14,16,65],['SUBSTITUTION','TEAM',20,18,75]] : data.scoreFor === 1 && data.scoreAgainst === 0 ? [['GOAL','TEAM',10,19,34],['SUBSTITUTION','TEAM',14,16,65],['SUBSTITUTION','TEAM',20,18,75]] : [['GOAL','TEAM',9,6,20],['GOAL','OPPONENT',null,null,40],['GOAL','OPPONENT',null,null,70],['SUBSTITUTION','TEAM',14,16,65],['SUBSTITUTION','TEAM',20,18,75]];
        for (const [index,[eventType,side,player,assist,minute]] of events.entries()) await create(MatchEvent, { matchId:match._id, eventType, side, elapsedSeconds:minute*60, sequence:index+1, ...(eventType === 'SUBSTITUTION' ? {playerInId:byNumber.get(player)._id,playerOutId:byNumber.get(assist)._id} : {playerId:player ? byNumber.get(player)._id : null,assistPlayerId:assist ? byNumber.get(assist)._id : null}) });
      }
      const participantIds = [...byNumber.values()].map((p) => p._id);
      for (const [title, date, objective] of [['Chiến thuật trước trận','2026-12-10','Chiến thuật'],['Thể lực và chuyển trạng thái','2026-12-08','Thể lực'],['Phối hợp & kiểm soát bóng','2026-12-03','Phối hợp']]) await create(TrainingSession, {seasonId:season._id,title,objective,startsAt:`${date}T11:00:00Z`,endsAt:`${date}T12:30:00Z`,venue:'Sân PitchPro',participantIds,status:'PUBLISHED',attendanceState:'OPEN'});
      await create(AuditLog, { actorId:admin._id, action:'REBUILD_DATABASE', entityType:'TEAM', entityId:team._id, changedFields:{ rosterCount:roster.length } });
      console.log(`Đã dựng lại: ${roster.length} cầu thủ, ${matches.length} trận đấu, 3 buổi tập.`);
    });
  } finally { await session.endSession(); }
}
main().catch((error) => { console.error('Không thể dựng lại:', error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
