require('dotenv').config();
const express = require('express');
const session = require('express-session');
const passport = require('passport');
const SteamStrategy = require('passport-steam').Strategy;
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const db = new Database(process.env.DB_FILE || 'stackup.sqlite');
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 steam_id TEXT PRIMARY KEY, nick TEXT NOT NULL DEFAULT '', friend_code TEXT NOT NULL DEFAULT '',
 elo INTEGER, faceit TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'Rifler',
 language TEXT NOT NULL DEFAULT 'Русский', bio TEXT NOT NULL DEFAULT '',
 avatar TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS favorites (
 owner_id TEXT NOT NULL, target_id TEXT NOT NULL,
 PRIMARY KEY(owner_id,target_id),
 FOREIGN KEY(owner_id) REFERENCES users(steam_id),
 FOREIGN KEY(target_id) REFERENCES users(steam_id)
);
`);

const baseUrl = process.env.BASE_URL;
if (!baseUrl || !process.env.SESSION_SECRET || !process.env.STEAM_API_KEY) {
 console.warn('Заполни BASE_URL, SESSION_SECRET и STEAM_API_KEY в .env');
}
passport.use(new SteamStrategy({
 returnURL: `${baseUrl}/auth/steam/return`,
 realm: `${baseUrl}/`,
 apiKey: process.env.STEAM_API_KEY
}, (identifier, profile, done) => {
 const steamId = profile.id;
 const avatar = profile.photos?.[2]?.value || profile.photos?.[0]?.value || '';
 try {
  db.prepare(`INSERT INTO users (steam_id,nick,avatar) VALUES (?,?,?)
   ON CONFLICT(steam_id) DO UPDATE SET avatar=excluded.avatar`)
   .run(steamId, profile.displayName || 'Player', avatar);
  done(null, { steamId });
 } catch (e) { done(e); }
}));
passport.serializeUser((user, done) => done(null, user.steamId));
passport.deserializeUser((steamId, done) => {
 try { const user = db.prepare('SELECT * FROM users WHERE steam_id=?').get(steamId); done(null, user ? {steamId:user.steam_id} : false); }
 catch(e) { done(e); }
});

app.set('trust proxy', 1);
app.use(express.json({limit:'30kb'}));
app.use(session({
 secret: process.env.SESSION_SECRET || 'replace-this-before-deploying',
 resave: false, saveUninitialized: false,
 cookie: { httpOnly:true, sameSite:'lax', secure: process.env.NODE_ENV==='production', maxAge: 1000*60*60*24*14 }
}));
app.use(passport.initialize());
app.use(passport.session());
app.use(express.static(path.join(__dirname,'public')));

function auth(req,res,next){ if(req.isAuthenticated()) return next(); res.status(401).json({error:'Нужно войти через Steam'}); }
function publicUser(row){return {steamId:row.steam_id,nick:row.nick,friendCode:row.friend_code,elo:row.elo,faceit:row.faceit,role:row.role,language:row.language,bio:row.bio,avatar:row.avatar};}

app.get('/auth/steam', passport.authenticate('steam', { failureRedirect:'/?login=failed' }));
app.get('/auth/steam/return', passport.authenticate('steam', { failureRedirect:'/?login=failed' }), (req,res)=>res.redirect('/'));
app.get('/logout',(req,res)=>req.logout(err=>{if(err)return res.status(500).send('Logout error');req.session.destroy(()=>res.redirect('/'));}));

app.get('/api/me', auth, (req,res)=>{
 const row=db.prepare('SELECT * FROM users WHERE steam_id=?').get(req.user.steamId);
 const fav=db.prepare('SELECT target_id FROM favorites WHERE owner_id=?').all(req.user.steamId).map(x=>x.target_id);
 res.json({user:publicUser(row),saved:fav});
});
app.put('/api/profile', auth, (req,res)=>{
 const {nick,friendCode,elo,faceit='',role='Rifler',language='Русский',bio=''}=req.body||{};
 if(typeof nick!=='string'||nick.trim().length<2||nick.trim().length>24) return res.status(400).json({error:'Ник должен содержать 2–24 символа'});
 if(typeof friendCode!=='string'||friendCode.trim().length<3||friendCode.trim().length>40) return res.status(400).json({error:'Проверь Steam Friend Code'});
 if(!Number.isInteger(elo)||elo<0||elo>50000) return res.status(400).json({error:'Premier ELO должен быть числом от 0 до 50000'});
 if(faceit!==''&&!['1','2','3','4','5','6','7','8','9','10'].includes(String(faceit))) return res.status(400).json({error:'Faceit Level должен быть от 1 до 10'});
 const roles=['Rifler','AWPer','Entry','Support','IGL','Lurker'];
 const languages=['Русский','English','Эстонский','Другой'];
 if(!roles.includes(role)||!languages.includes(language)||typeof bio!=='string'||bio.length>240) return res.status(400).json({error:'Проверь роль, язык и описание'});
 db.prepare(`UPDATE users SET nick=?,friend_code=?,elo=?,faceit=?,role=?,language=?,bio=? WHERE steam_id=?`)
  .run(nick.trim(),friendCode.trim(),elo,String(faceit),role,language,bio.trim(),req.user.steamId);
 res.json({user:publicUser(db.prepare('SELECT * FROM users WHERE steam_id=?').get(req.user.steamId))});
});
app.get('/api/players',auth,(req,res)=>{
 const rows=db.prepare('SELECT * FROM users WHERE steam_id<>? AND nick<>"" AND friend_code<>"" AND elo IS NOT NULL ORDER BY created_at DESC LIMIT 300').all(req.user.steamId);
 res.json({players:rows.map(publicUser)});
});
app.post('/api/favorites/:target',auth,(req,res)=>{
 const target=req.params.target;
 if(target===req.user.steamId) return res.status(400).json({error:'Нельзя добавить себя'});
 const exists=db.prepare('SELECT steam_id FROM users WHERE steam_id=?').get(target);
 if(!exists)return res.status(404).json({error:'Игрок не найден'});
 const has=db.prepare('SELECT 1 FROM favorites WHERE owner_id=? AND target_id=?').get(req.user.steamId,target);
 if(has)db.prepare('DELETE FROM favorites WHERE owner_id=? AND target_id=?').run(req.user.steamId,target);
 else db.prepare('INSERT OR IGNORE INTO favorites(owner_id,target_id) VALUES(?,?)').run(req.user.steamId,target);
 const saved=db.prepare('SELECT target_id FROM favorites WHERE owner_id=?').all(req.user.steamId).map(x=>x.target_id);
 res.json({saved});
});
app.get('/health',(req,res)=>res.json({ok:true}));
const port=Number(process.env.PORT||3000);
app.listen(port,()=>console.log(`STACKUP running on http://localhost:${port}`));
