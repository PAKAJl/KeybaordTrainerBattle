# Keyboard Trainer Battle

## Project Overview

This is a local-network "keyboard boss battle" training app with separate admin and student interfaces. Students connect over Wi-Fi and damage a shared boss with every correct keystroke. Damage depends on typing speed, error-free streak (combo), and accuracy; critical hits are possible. The teacher configures the boss and monitors the battle in real time.

## Stack & Technologies

- Frontend: HTML, CSS, native JavaScript
- Backend: Node.js, Express, Socket.IO
- Database: MongoDB (mongoose), with in-memory fallback when DB is unavailable
- Networking: Local Wi-Fi network connection between admin and user devices

## Project Structure

- `admin/` - Admin interface (boss setup, live battle dashboard, archive, texts, settings)
- `user/` - Student interface (login, text selection, typing battle, result)
- `server/` - Express + Socket.IO server, routes, round/boss manager
- `public/` - Shared static assets (`common.css/js`) and boss images
- `public/bosses/` - Boss images (add new files here to make them selectable)
- `database/` - DB seed/default texts

## Key Commands

### Development
- Install dependencies: `npm install`
- Start development server: `npm run dev`
- Run server: `npm start` or `node server/app.js`
- Seed texts: `npm run seed`

### Docker
- Start (auto-detect LAN IP): `npm run docker:up`
- Stop: `npm run docker:down`

## Network Configuration

- Both admin and student devices must be on the same local Wi-Fi network.
- Server listens on `0.0.0.0:3000`.
- Admin: `http://[server-ip]:3000/admin`
- Student: `http://[server-ip]:3000/user`

## Boss Battle Mechanics

- The teacher configures a boss before starting a session: name, image (from `public/bosses/`), max HP, regeneration (HP/sec).
- Boss state is shared for the whole session and authoritative on the server (`server/rounds.js`).
- Each correct keystroke deals damage: `(cpm + streak) * accuracyFactor`.
  - `cpm` = current typing speed (chars/min).
  - `streak` = consecutive correct keystrokes (combo), resets on error.
  - `accuracyFactor` = accuracy% / 100.
- Critical hit chance = `accuracyFactor / 2` (50% at 100% accuracy). Crit multiplies damage by 3.
- Boss regeneration is applied on server ticks (HP/sec), capped at max HP.
- At HP <= 0 the boss is defeated (victory state). The teacher ends/saves the session manually.

## Admin Functionality

- Log in with admin password.
- Configure boss (name, image, HP, regen) and start a session.
- See shared boss HP/image, live total damage, and floating `-damage` popups.
- View live participant table (can be hidden in settings).
- Finish session with a label (saved to archive), view archive, manage texts.

## User Functionality

- Log in with alias + personal code.
- Select a text and type in single-line "tape" mode (current char centered).
- See boss image/HP, personal speed/accuracy/errors/current damage.
- Deal damage on correct keystrokes; see `-damage` float and boss hit animation.
- Crits deal x3 damage.

## Environment Variables

- `PORT` - Server port (default: 3000)
- `DB_URI` - MongoDB connection string
- `ADMIN_PASSWORD` - Admin password
- `JWT_SECRET` - Admin token secret (falls back to `ADMIN_PASSWORD`)
- `NETWORK_IP` - Server LAN IP for logs
- `AUTO_SEED` - Auto-seed texts when DB is empty
- `SEED_DEMO_USER` - Create demo student on seed

## Development Notes

- Socket.IO client is served locally from `/vendor` (works without internet).
- Frontend changes in `admin/`, `user/`, `public/` are picked up on refresh; server changes require restart.
- Add boss images to `public/bosses/` (png/jpg/webp/svg/gif) to make them available in admin setup.