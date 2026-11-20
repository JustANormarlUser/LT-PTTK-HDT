const express = require('express');
const rateLimit = require('express-rate-limit');
const { h, bad } = require('../util');
const { login, auth, changePassword } = require('../auth');

const r = express.Router();
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { message: 'Quá nhiều lần đăng nhập, hãy thử lại sau 15 phút' } });

r.post('/login', loginLimit, h(async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) throw bad('Nhập tên đăng nhập và mật khẩu');
  res.json(await login(username, password));
}));
r.get('/me', auth({ allowMust: true }), h(async (req, res) => res.json({ user: { ...req.user, must: !!req.user.must } })));
r.post('/change-password', auth({ allowMust: true }), h(async (req, res) => {
  await changePassword(req.user.id, req.body?.mat_khau_cu, req.body?.mat_khau_moi);
  res.json({ ok: true });
}));

module.exports = r;
