# CampusFind — Lost & Found

CampusFind is a college project web app with a Node.js/Express API and a MySQL/MariaDB database. Use phpMyAdmin to create and manage the database. The app supports account registration/login, lost and found reports with photos, search/filter, editing and deleting a user's own reports, and logout.

## Setup with XAMPP and phpMyAdmin on Windows

1. Install Node.js LTS and XAMPP.
2. Open the XAMPP Control Panel and start **MySQL**. Apache is only needed if you want to open phpMyAdmin through its local page.
3. Open `http://localhost/phpmyadmin` and sign in. Select **Import**, choose this project's `database.sql`, then select **Import** at the bottom. The script creates the `campusfind` database and its tables.
4. In this project folder, copy `.env.example` to `.env` and set your MySQL values. The defaults work with a standard local XAMPP install:

   ```env
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_NAME=campusfind
   DB_USER=root
   DB_PASSWORD=
   ```

   If your MySQL root user has a password, put it after `DB_PASSWORD=`. Set `JWT_SECRET` to a private random string of at least 32 characters.

5. In PowerShell in the project folder, run:

   ```powershell
   npm install
   npm start
   ```

6. Open `http://localhost:3000`.

The Node app connects to the MySQL server; phpMyAdmin is the browser interface for importing and viewing the database. User passwords are stored as bcrypt hashes. Do not publish `.env` or use the default database credentials on a public server.

## Deploy the full app on Netlify

The project includes a Netlify Functions adapter for the Express API. The normal Netlify Drop upload only publishes static files and does not run `server.js` or build Functions, so deploy this project from a Git-connected site or with the Netlify CLI.

Before deploying, move the database to a MySQL/MariaDB provider that accepts connections from the internet and import `database.sql` there. The XAMPP database on your laptop cannot serve the public Netlify site; keep its port closed to the internet. Add these values in the Netlify site's environment-variable settings (Functions/runtime scope): `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, and a private `JWT_SECRET` at least 32 characters long. Do not put database passwords in frontend code or commit them to Git. Redeploy after changing environment variables.

For a Git-connected Netlify site, push this project to the connected repository. The included `netlify.toml` sets the build command, publish folder, API rewrite, and Functions directory.

For a CLI deploy from PowerShell, first run `npm.cmd install`, then log in and link this folder to your existing Netlify site. Build and deploy with:

```powershell
npm.cmd run build
npx netlify-cli deploy --prod --dir=dist --functions=netlify/functions
```

The hosted API is then served through the same `/api/...` paths used by the frontend.

## Database tables

- `users`: account name, email, password hash, and creation time.
- `reports`: lost/found item details, optional uploaded image data, owner, and timestamps.

Deleting an account cascades to its reports. Report edit/delete endpoints check ownership.
