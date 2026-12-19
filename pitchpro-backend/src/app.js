const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const mongoose = require('mongoose');
const path = require('path');
const { requireTeamMembership } = require('./middleware/teamIsolation');
const { authenticate, requireReadyUser } = require('./middleware/auth');

const app = express();

// Middlewares
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads/avatars', express.static(path.join(__dirname, '..', 'uploads', 'avatars'), { index: false, fallthrough: false }));
app.use('/uploads/logos', express.static(path.join(__dirname, '..', 'uploads', 'logos'), { index: false, fallthrough: false }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Health check endpoint
app.get('/api/v1/health', (req, res) => {
  const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    database: dbStatus,
    uptime: process.uptime(),
  });
});

app.use('/api/v1/auth', require('./routes/auth'));
app.use('/api/v1/system', require('./routes/system'));
app.use('/api/v1/teams', require('./routes/teams'));
app.use(['/api/v1/bootstrap', '/api/v1/notifications', '/api/v1/players', '/api/v1/trainings', '/api/v1/tactics', '/api/v1/admin', '/api/v1/matches'], authenticate, requireReadyUser, requireTeamMembership());
app.use('/api/v1/bootstrap', require('./routes/bootstrap'));
app.use('/api/v1/notifications', require('./routes/notifications'));
app.use('/api/v1/players', require('./routes/players'));
app.use('/api/v1/trainings', require('./routes/trainings'));
app.use('/api/v1/tactics', require('./routes/tactics'));
app.use('/api/v1/admin', require('./routes/admin'));
app.use('/api/v1/matches', require('./routes/lineups'));
app.use('/api/v1/matches', require('./routes/matchResults'));
app.use('/api/v1/matches', require('./routes/matches'));

// In production, serve the built frontend and API from the same origin so
// refresh cookies also work when users reload a client-side route.
if (process.env.NODE_ENV === 'production') {
  const frontend = path.join(__dirname, '..', '..', 'pitchpro-frontend', 'dist');
  app.use(express.static(frontend));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/uploads/') || !req.accepts('html')) return next();
    return res.sendFile(path.join(frontend, 'index.html'));
  });
}

// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Cannot ${req.method} ${req.originalUrl}`,
    },
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[Error]', err);
  const statusCode = err.status || 500;
  res.status(statusCode).json({
    error: {
      code: err.code || 'INTERNAL_SERVER_ERROR',
      message: err.message || 'Lỗi máy chủ nội bộ',
    },
  });
});

module.exports = app;

