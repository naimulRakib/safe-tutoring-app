# 🛡️ ScholarGrid

**The First Safe Operating System (Safe-OS) for Home Education in Bangladesh.**

A modern, full-stack platform that solves the logistics, trust, and safety crisis in home tutoring using **PostGIS Radar**, **Escrow Payments**, and **Real-time Safety Protocols**.

![ScholarGrid Banner](https://via.placeholder.com/1200x400.png?text=SCHOLARGRID+OS+BANNER)

🚀 **Live Demo:** [https://scholar-grid.vercel.app/](https://scholar-grid.vercel.app/)

---

## 👥 Team Lightborn

| Member | Role |
| :--- | :--- |
| **Naimul Islam** | Lead Architect & Full Stack |
| **Safat Ahmed** | Frontend UI/UX |
| **Al Nahian Alif** | Backend & Security |

**Mentor & Advisor:** S M ABU FAYEEM  
**Dedicated to:** Shera 23

---

## ✨ Features

### 📍 Hyper-Local Radar (Divide & Conquer)
* **PostGIS Intelligence:** Finds verified tutors within specific clusters (e.g., 500m radius in Mirpur).
* **Traffic Killer:** Connects neighbors to neighbors, eliminating long commutes.
* **Low-Token AI:** Uses zone-based filtering to reduce AI processing costs.

### 🔐 Double-Lock Finance
* **Escrow Security:** Demo class payments are held securely by the system.
* **2-Step OTP Handshake:**
    1.  **Arrival Code:** Tutor proves they are at the door.
    2.  **Release Code:** Student releases payment after class.

### 🛡️ Safety & Privacy Infrastructure
* **Panic Protocol:** A dedicated "SOS" button for tutors that streams live location to Admin HQ.
* **Privacy Shield:** Contact details (Phone/Address) are hidden until a "Digital Handshake" is accepted.
* **Ghost ID Handling:** Robust system to handle bulk-imported data without crashing.

### ⚡ Smart Operations
* **QR Attendance:** Digital signature for every class session.
* **Connection Manager:** Unified inbox for managing proposals and active contracts.
* **University Verification:** Automatic email validation for BUET, DMC, DU, etc.

---

## 🚀 Quick Start

### Prerequisites
* **Node.js** 18+ and npm
* A **Supabase** Project (PostgreSQL + Auth)
* Enabled **PostGIS** Extension in Supabase

### Installation

1.  **Clone the repository**
    ```bash
    git clone [https://github.com/naimulRakib/safe-tutoring-app.git](https://github.com/naimulRakib/safe-tutoring-app.git)
    cd safe-tutoring-app
    ```

2.  **Install dependencies**
    ```bash
    npm install
    # or
    yarn install
    ```

3.  **Set up Environment Variables**
    Create a `.env.local` file in the root directory:
    ```env
    NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
    NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
    ```

4.  **Database Setup (SQL)**
    Run the provided SQL scripts (in `/database` folder) to:
    * Enable `postgis`.
    * Create tables (`tutors`, `safety_alerts`, `contracts`, etc.).
    * Set up RLS policies.

5.  **Run the Development Server**
    ```bash
    npm run dev
    ```
    Open your browser to [http://localhost:3000](http://localhost:3000)

---

## 🔧 Key Technologies

* **Framework:** [Next.js 15](https://nextjs.org/) (App Router & Server Actions)
* **Database:** [Supabase](https://supabase.com/) (PostgreSQL + Realtime)
* **Geospatial:** [PostGIS](https://postgis.net/) (Location Indexing)
* **Maps:** [Leaflet](https://leafletjs.com/) & React-Leaflet (Dark Mode Tiles)
* **Styling:** [Tailwind CSS](https://tailwindcss.com/)
* **Icons:** [Lucide React](https://lucide.dev/)
* **AI/API:** Groq SDK, Gemini 2.0 Flash, Identity Zone Tracker

---

## 📂 Project Structure

```text
scholar-grid/
├── app/                          # ⚡ Core Application Logic (Next.js App Router)
│   ├── (main)/                   # Main application routes
│   │   ├── dashboard/            # 🎓 Main User Dashboard (Student & Tutor)
│   │   │   └── page.tsx
│   │   ├── gps/                  # 📍 Hyper-Local Radar
│   │   │   └── page.tsx
│   │   ├── studentprofile/
│   │   │   └── [id]/page.tsx
│   │   └── tutorprofile/
│   │       └── [id]/page.tsx
│   ├── admin/                    # Admin Control Center routes
│   │   └── safety/               # 🚨 Safety HQ (Live Panic Feed & Map)
│   │       ├── page.tsx
│   │       └── SafetyMap.tsx     # Co-located component, only used here
│   ├── auth/                     # 🔐 Authentication Routes
│   │   ├── callback/
│   │   └── login/
│   ├── layout.tsx                # Root Layout (Global Fonts & CSS)
│   └── page.tsx                  # Landing Page
│
├── components/                   # 🧩 Shared & Reusable Components
│   ├── features/                 # Components for specific application features
│   │   ├── chat/                 # Real-time Communication
│   │   │   ├── ChatWindow.tsx
│   │   │   ├── Inbox.tsx
│   │   │   └── AppointmentScheduler.tsx
│   │   ├── dashboard/            # Dashboard-specific components
│   │   │   ├── ConnectionManager.tsx
│   │   │   └── StatsCard.tsx
│   │   ├── safety/               # Safety-related components
│   │   │   └── PanicButton.tsx
│   │   └── verification/         # User verification components
│   │       └── VarsityVerifications.tsx
│   ├── layouts/                  # Reusable layout components
│   │   └── DashboardLayout.tsx   # Example: Wrapper for user dashboards
│   └── ui/                       # Primitive, reusable UI components
│       ├── Button.tsx            # Example
│       └── Card.tsx              # Example
│
├── public/                       # 🖼️ Static Assets
│   ├── images/                   # Banners & Screenshots
│   └── leaflet/                  # Map Markers & Icons
│
├── utils/                        # 🛠️ Utility Functions
│   └── supabase/
│       ├── client.ts             # Client-side Supabase Instance
│       └── server.ts             # Server-side Supabase Instance
│
├── .env.local                    # 🔑 Environment Variables (Git Ignored)
├── next.config.js                # Next.js Configuration
├── package.json                  # Dependencies & Scripts
└── README.md                     # Project Documentation
🎨 Features Breakdown
1. The Radar (GPS)
Interactive map that visualizes "Identity Zones." Students can click a location to find tutors sorted by physical proximity. LLM integration ensures smart recommendations.

2. Admin Safety HQ
A real-time dashboard for administrators to monitor "Panic Button" triggers. It displays live traces of tutors in distress, even for non-registered (Ghost ID) users.

3. Connection Manager
Replaces standard chat lists. It separates "Incoming Signals" (Pending Proposals) from "Active Links" (Confirmed Students), unlocking profile data only after acceptance.

4. Escrow Payment on Double OTP Handshake
Secure transaction model where funds are released only after both parties verify the session.

5. Digital Signatures
QR-based attendance system ensuring every offline work session is digitally logged and verified.

🌐 Deployment
Deployed to Vercel: https://scholar-grid.vercel.app/

Push your code to GitHub.

Import the project into Vercel.

Crucial: Add your Environment Variables (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY) in the Vercel Settings.

Click Deploy.

🐛 Troubleshooting
Map Not Showing / "Window is not defined"

Make sure you are importing the map component dynamically with ssr: false.

Check if leaflet/dist/leaflet.css is imported in your SafetyMap.tsx.

"Param must be awaited" Error (Next.js 15)

In your [id]/page.tsx files, ensure you are using const { id } = await params; instead of accessing params.id directly.

Database Connection Failed

Verify your .env.local file exists and has the correct Supabase keys.

Check if your database is paused in the Supabase Dashboard.

Ghost ID / Fake Data Errors

If the Admin Dashboard crashes on "Unknown User," ensure your fetchData function handles null senders gracefully (as fixed in AdminSafetyPage.tsx).

Build Errors

Delete the .next folder and node_modules, then run npm install again.

Ensure you are using Node.js 18.17 or higher.

📝 License
This project is open source and available under the MIT License. It is intended for educational purposes and HackJam 2025 submission.

📧 Contact
For questions, support, or to report a bug, please open an issue on our GitHub Repository.

Team Lightborn GitHub: @naimulRakib

Hackathon: HackJam 2025
