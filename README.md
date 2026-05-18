# Orbit Exchange

A fast MVP for a web-based multiplayer market simulation game.

## What Is Built

- Create a live room
- Share a room code
- Players join with name, team, and role
- Host starts, pauses, resumes, advances rounds, ends, and resets
- Players buy and sell space resources
- Prices change every round
- Live leaderboard updates
- Live activity feed updates
- No external packages required

## Run Locally

```bash
node server.js
```

Then open:

```txt
http://localhost:3000
```

For same-Wi-Fi testing, your teammates can join from your local IP:

```txt
http://YOUR_LOCAL_IP:3000
```

Windows command to find your local IP:

```powershell
ipconfig
```

Look for the IPv4 address under your Wi-Fi adapter.

## Deploy Free

Use Render free tier:

1. Push this folder to GitHub.
2. Create a new Render Web Service.
3. Connect the GitHub repo.
4. Use:
   - Build command: leave blank
   - Start command: `node server.js`
5. Deploy.

Render will give you a public URL like:

```txt
https://orbit-exchange.onrender.com
```

Share that URL with players.

## Important MVP Notes

This version stores rooms in server memory. That is perfect for a same-day event, but rooms reset if the server restarts or sleeps.

For a more permanent version, add Supabase or another database later.

## Fastest Same-Day Procedure

1. Open a terminal in this folder.
2. Run `node server.js`.
3. Open `http://localhost:3000`.
4. Click Create Room.
5. Share the room code with players.
6. If everyone is on the same Wi-Fi, share your local IP URL.
7. If people are remote, deploy to Render and share the Render URL.
