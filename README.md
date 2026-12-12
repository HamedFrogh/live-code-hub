# LiveCode-Hub: Collaborate, Connect, and Code in Real-Time

LiveCode-Hub is a real-time, collaborative code editor designed for seamless teamwork. With features that enable simultaneous editing, integrated communication, and versatile file management, this platform is perfect for developers, educators, and coding enthusiasts working in dynamic environments.

---

## 🚀 Features

### Real-Time Collaboration
- Simultaneous editing across multiple files with instant synchronization.
- Visual indicators to show who is editing in real-time.

### File Management
- Create, edit, save, delete, and organize files and folders effortlessly.
- Export the entire project as a downloadable zip file.

### Communication Tools
- Integrated group chat for seamless team communication.
- Notifications for user join/leave events.
- Presence indicators to display active and offline participants.

### Advanced Coding Features
- **Language Support**: Compatibility with various programming languages.
- **Syntax Highlighting**: Auto-detect and highlight syntax for enhanced readability.
- **Code Execution**: Press Run (or Ctrl+Enter) to run the open file in 25+ languages, with an Input box for programs that read input and a console that shows output, errors and the exit code. See [Running code](#-running-code).
- **Auto-suggestions**: Smart code recommendations based on the active language.

### Collaboration Enhancements
- Collaborative drawing tools for brainstorming and planning.
- Instant live preview of project changes during development.

### Customization Options
- Personalize your coding experience with adjustable font sizes, themes, and layouts.

---

## 🛠️ Tech Stack

### Frontend
- **React**: For building the user interface.
- **TypeScript**: Ensuring type safety and scalability.
- **React Router**: For managing navigation.
- **Tailwind CSS**: For a responsive and modern design.

### Backend
- **Node.js**: For server-side logic.
- **Express.js**: For building RESTful APIs.
- **Socket.io**: For real-time communication.

### Deployment
- **Git** & **GitHub**: Version control and collaboration.
- **Vercel**: For fast and efficient deployment.

---

## ▶️ Running code

- **Python** runs in the browser with [Pyodide](https://pyodide.org) (CPython 3.14 in WebAssembly). Output appears as it prints, `input()` reads the Input box, other `.py` files and data files in the project can be imported or opened, and packages such as numpy, pandas and matplotlib load on their own.
- **JavaScript** runs in the browser too, with `console`, `process.stdout`, `require("fs").readFileSync(0)`, `require("readline")` and `prompt()` for input. Files that use other Node modules or `import` run on the server with real Node.
- **Other languages** (C, C++, Java, C#, Go, Rust, Kotlin, TypeScript, Ruby, PHP, Bash and more) run on [Wandbox](https://wandbox.org), a free compiler service that needs no account or key. The browser calls Wandbox directly and streams the output as the program prints it, so a sleeping backend never slows a run. If the browser can't reach Wandbox, the run goes through the backend's `POST /api/run` instead (`GET /api/run/languages` lists what it supports).
- Programs stop after 30 seconds in the browser (40 on Wandbox) or on Stop, so an endless loop never freezes the page. The server route allows 20 runs a minute per user.
- To use your own [Piston](https://github.com/engineer-man/piston) server instead of Wandbox, set `PISTON_URL` (for example `https://your-piston.example.com/api/v2`) and, if it needs a key, `PISTON_TOKEN` on the backend.

---

## 📚 Installation

Follow these steps to set up LiveCode-Hub locally:

1. **Clone the Repository**
   ```bash
   git clone https://github.com/your-username/LiveCode-Hub.git
   cd LiveCode-Hub
