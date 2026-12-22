# NoteShare

A notes-sharing web app for college students. Students upload their notes, classmates log in to view and download them, and every note has its own doubts section where students can ask questions and reply to each other.

## Features

- Signup and login with password hashing (bcrypt) and JWT authentication
- Colleges and universities (Phase 1): choose your university first, then search and pick your college within it at signup, with a "My college is not listed" request option
- Course selection at signup (B.Tech, BCA, MBA, Diploma)
- Note visibility: share a note with everyone, only your university, or only your college
- Upload notes as PDF, JPG or PNG (max 10 MB)
- Browse notes with search and filters by branch, semester, course and college
- Download notes (login required)
- Delete your own notes
- Doubts section on every note: post doubts, reply, mark as solved
- Only the person who asked a doubt can mark it solved or delete it

## Tech stack

| Part | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js, Express |
| Database | PostgreSQL |
| Auth | JWT, bcryptjs |
| File upload | Multer + Cloudinary (private files) |

## Screenshots

| Login | Home |
|---|---|
| ![Login](screenshots/login.png) | ![Home](screenshots/home.png) |

| Upload | Note and doubts |
|---|---|
| ![Upload](screenshots/upload.png) | ![Note](screenshots/note.png) |

## Run locally

1. Clone the repo
```bash
   git clone https://github.com/upadhyayuday85-source/noteshare.git
   cd noteshare/backend
```
2. Install dependencies
```bash
   npm install
```
3. Create a `.env` file in the `backend` folder (see `.env.example`)
```
   PORT=5000
   JWT_SECRET=replace-with-a-random-secret-at-least-32-characters
```
4. Start the server
```bash
   npm run dev
```
5. Open `frontend/login.html` with VS Code Live Server (or any static server)

## Project structure

```
noteshare/
├── backend/
│   ├── server.js
│   ├── db.js
│   ├── middleware/auth.js
│   └── routes/
│       ├── auth.js
│       ├── notes.js
│       └── doubts.js
└── frontend/
    ├── signup.html, login.html, home.html
    ├── upload.html, note.html
    ├── css/style.css
    └── js/
```

## API overview

| Method | Endpoint | Description |
|---|---|---|
| POST | /api/auth/signup | Create an account |
| POST | /api/auth/login | Log in and get a token |
| GET | /api/universities | List/search universities |
| GET | /api/colleges | List/search colleges (filter by university) |
| POST | /api/colleges/request | Request a college that is not listed |
| GET | /api/notes | List notes (search, branch, semester, course, college filters) |
| POST | /api/notes | Upload a note |
| DELETE | /api/notes/:id | Delete your own note |
| GET | /api/notes/:id/doubts | List doubts with replies |
| POST | /api/notes/:id/doubts | Post a doubt |
| POST | /api/doubts/:id/replies | Reply to a doubt |
| PATCH | /api/doubts/:id/solved | Mark solved or unsolved |

## Planned improvements

- Upvotes for helpful notes
- Profile page with "My uploads"

## Author

Uday Upadhyay
- GitHub: [upadhyayuday85-source](https://github.com/upadhyayuday85-source)
- LinkedIn: [Uday Upadhyay](https://www.linkedin.com/in/uday-upadhyay-22052008bp)