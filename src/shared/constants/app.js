import {
  Bell, CalendarClock, CalendarDays, ClipboardCheck, Dumbbell, FileText,
  GraduationCap, LayoutDashboard, ShieldCheck, Trophy, UserPlus, Users, Wallet,
} from "lucide-react";

export const navigation = [
  { section: "OVERVIEW", items: [
    { name: "Dashboard", icon: LayoutDashboard },
    { name: "Notice Board", icon: Bell },
    { name: "Academy Profile", icon: ShieldCheck },
  ] },
  { section: "ACADEMY", items: [
    { name: "Students", icon: Users },
    { name: "Admissions", icon: UserPlus },
    { name: "Batches & Classes", icon: CalendarDays },
    { name: "Class Attendance", icon: ClipboardCheck },
    { name: "Ground Management", icon: Dumbbell },
  ] },
  { section: "ACADEMICS", items: [
  { name: "Fees & Payments", icon: Wallet },
    { name: "Timetable", icon: CalendarClock },
    { name: "Teachers & Trainers", icon: GraduationCap },
    { name: "Notes", icon: FileText },
    { name: "Examinations", icon: FileText },
    { name: "Results & Rankings", icon: Trophy },
  ] },
];

export const rolePages = {
  admin: ["Dashboard", "Notice Board", "Academy Profile", "Students", "Admissions", "Batches & Classes", "Class Attendance", "Ground Management", "Fees & Payments", "Timetable", "Teachers & Trainers", "Notes", "Examinations", "Results & Rankings"],
  teacher: ["Dashboard", "Notice Board", "Timetable", "Class Attendance", "Ground Management", "Notes", "Examinations", "Results & Rankings"],
  student: ["Dashboard", "Notice Board", "Timetable", "Class Attendance", "Ground Management", "Fees & Payments", "Notes", "Examinations", "Results & Rankings"],
};

export const roleWritePages = {
  admin: rolePages.admin,
  teacher: ["Timetable", "Class Attendance", "Ground Management", "Notes", "Examinations", "Results & Rankings"],
  student: [],
};

export const pagePaths = {
  Dashboard: "/dashboard",
  "Notice Board": "/notices",
  "Academy Profile": "/academy-profile",
  Students: "/students",
  Admissions: "/admissions",
  "Batches & Classes": "/batches",
  "Class Attendance": "/attendance",
  "Ground Management": "/ground-management",
  "Fees & Payments": "/fees",
  Timetable: "/timetable",
  "Teachers & Trainers": "/teachers",
  Notes: "/notes",
  Examinations: "/examinations",
  "Results & Rankings": "/results",
};

export const pageForPath = Object.fromEntries(
  Object.entries(pagePaths).map(([page, path]) => [path, page]),
);

export const weekdayOrder = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const resourceForPage = {
  "Notice Board": "notices",
  Timetable: "timetable",
  Students: "students", Admissions: "admissions", "Batches & Classes": "batches",
  "Class Attendance": "attendance", "Ground Management": "grounds", "Fees & Payments": "payments",
  "Teachers & Trainers": "trainers", Notes: "notes", Examinations: "examinations",
  "Results & Rankings": "results", "Academy Profile": "profile",
};

export const columnDefinitions = {
  "Notice Board": [["name", "Notice title"], ["description", "Message"], ["date", "Date"], ["audience", "Audience"], ["status", "Status"]],
  Timetable: [["batch", "Batch"], ["day", "Day"], ["startTime", "Start time"], ["endTime", "End time"], ["activityType", "Session type"], ["name", "Activity"], ["location", "Location"], ["trainer", "Trainer"], ["status", "Status"]],
  Students: [["name", "Student"], ["prn", "PRN Number"], ["id", "Student ID"], ["course", "Course"], ["batch", "Batch"], ["parentPhone", "Parent contact"], ["attendance", "Attendance"], ["status", "Status"]],
  Admissions: [["name", "Applicant"], ["prn", "PRN Number"], ["id", "Application ID"], ["course", "Course"], ["batch", "Batch"], ["date", "Applied"], ["phone", "Contact"], ["status", "Status"]],
  "Batches & Classes": [["course", "Course"], ["name", "Batch"], ["feeAmount", "Course fee"], ["trainer", "Lead trainer"], ["schedule", "Schedule"], ["students", "Students"], ["status", "Status"]],
  "Class Attendance": [["name", "Student"], ["batch", "Batch"], ["date", "Date"], ["time", "Check-in"], ["status", "Attendance"]],
  "Ground Management": [["name", "Facility"], ["type", "Activity"], ["schedule", "Schedule"], ["capacity", "Capacity"], ["status", "Status"]],
  "Fees & Payments": [["name", "Student"], ["receiptNumber", "Receipt number"], ["description", "Description"], ["amount", "Amount"], ["date", "Date"], ["status", "Payment"]],
  "Teachers & Trainers": [["name", "Trainer"], ["role", "Role"], ["specialization", "Specialization"], ["batches", "Allocation"], ["status", "Status"]],
  Notes: [["name", "Notes title"], ["subject", "Subject"], ["attachment", "Attachment"], ["status", "Status"]],
  Examinations: [["name", "Examination"], ["subject", "Subject"], ["date", "Date & time"], ["duration", "Duration"], ["students", "Candidates"], ["status", "Status"]],
  "Results & Rankings": [["name", "Student"], ["score", "Score"], ["percentile", "Percentile"], ["batch", "Batch"], ["status", "Performance"]],
  "Academy Profile": [["name", "Academy"], ["subtitle", "Motto"], ["address", "Address"], ["phone", "Contact"], ["email", "Email"], ["status", "Status"]],
};

export const headings = {
  "Notice Board": ["Notice board", ""],
  Timetable: ["Timetable management", ""],
  Students: ["Student directory", ""],
  Admissions: ["Admission applications", ""],
  "Batches & Classes": ["Batches & classes", ""],
  "Class Attendance": ["Class attendance", ""],
  "Ground Management": ["Ground management", ""],
  "Fees & Payments": ["Fees & payments", ""],
  "Teachers & Trainers": ["Teachers & trainers", ""],
  Notes: ["Notes", ""],
  Examinations: ["Examinations", ""],
  "Results & Rankings": ["Results & rankings", ""],
  "Academy Profile": ["Academy profile", ""],
};

export const weeklyData = [
  { day: "Mon", attendance: 82, enrolments: 45 }, { day: "Tue", attendance: 91, enrolments: 59 },
  { day: "Wed", attendance: 87, enrolments: 51 }, { day: "Thu", attendance: 94, enrolments: 64 },
  { day: "Fri", attendance: 89, enrolments: 54 }, { day: "Sat", attendance: 97, enrolments: 75 },
  { day: "Sun", attendance: 72, enrolments: 38 },
];
