import {
  Bell, BookOpen, Building2, CalendarClock, ClipboardCheck, Dumbbell, FileText,
  GraduationCap, LayoutDashboard, ShieldCheck, Trophy, UserPlus, Users, Wallet,
} from "lucide-react";

export const navigation = [
  { section: "PRIME", items: [
    { name: "Paper Setting", icon: FileText },
    { name: "Academy Connectors", icon: Building2 },
  ] },
  { section: "OVERVIEW", items: [
    { name: "Dashboard", icon: LayoutDashboard },
    { name: "Notice Board", icon: Bell },
    { name: "Academy Profile", icon: ShieldCheck },
  ] },
  { section: "ACADEMY", items: [
    { name: "Courses & Batches", icon: BookOpen },
    { name: "Students", icon: Users },
    { name: "Admissions", icon: UserPlus },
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
    { name: "Selection", icon: Trophy },
  ] },
];

export const rolePages = {
  prime: ["Paper Setting", "Academy Connectors"],
  admin: ["Dashboard", "Notice Board", "Academy Profile", "Courses & Batches", "Students", "Admissions", "Class Attendance", "Ground Management", "Fees & Payments", "Timetable", "Teachers & Trainers", "Notes", "Examinations", "Results & Rankings", "Selection"],
  teacher: ["Dashboard", "Notice Board", "Students", "Timetable", "Class Attendance", "Ground Management", "Notes", "Examinations", "Results & Rankings"],
  student: ["Dashboard", "Notice Board", "Courses & Batches", "Students", "Timetable", "Class Attendance", "Ground Management", "Fees & Payments", "Notes", "Examinations", "Results & Rankings"],
};

export const roleWritePages = {
  prime: ["Paper Setting", "Academy Connectors"],
  admin: rolePages.admin,
  teacher: ["Timetable", "Class Attendance", "Ground Management", "Notes", "Examinations", "Results & Rankings"],
  student: [],
};

export const pagePaths = {
  "Paper Setting": "/paper-setting",
  "Academy Connectors": "/academy-connectors",
  Dashboard: "/dashboard",
  "Notice Board": "/notices",
  "Academy Profile": "/academy-profile",
  "Courses & Batches": "/courses-batches",
  Students: "/students",
  Admissions: "/admissions",
  "Class Attendance": "/attendance",
  "Ground Management": "/ground-management",
  "Fees & Payments": "/fees",
  Timetable: "/timetable",
  "Teachers & Trainers": "/teachers",
  Notes: "/notes",
  Examinations: "/examinations",
  "Results & Rankings": "/results",
  Selection: "/selection",
};

export const pageForPath = Object.fromEntries(
  Object.entries(pagePaths).map(([page, path]) => [path, page]),
);

export const weekdayOrder = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const resourceForPage = {
  "Notice Board": "notices",
  Courses: "courses",
  Timetable: "timetable",
  Students: "students", Admissions: "admissions", "Batches & Classes": "batches",
  "Class Attendance": "attendance", "Ground Management": "grounds", "Fees & Payments": "payments",
  "Teachers & Trainers": "trainers", Notes: "notes", Examinations: "examinations",
  "Results & Rankings": "results", "Academy Profile": "profile", Selection: "selections",
};

export const columnDefinitions = {
  Courses: [["name", "Course"], ["feeAmount", "Default fee"], ["status", "Status"]],
  "Notice Board": [["name", "Notice title"], ["description", "Message"], ["date", "Date"], ["audience", "Audience"], ["status", "Status"]],
  Timetable: [["batch", "Batch"], ["day", "Day"], ["startTime", "Start time"], ["endTime", "End time"], ["activityType", "Session type"], ["name", "Activity"], ["location", "Location"], ["trainer", "Trainer"], ["status", "Status"]],
  Students: [["name", "Student"], ["course", "Course"], ["batch", "Batch"], ["basicInfo", "Basic info"], ["academicInfo", "Academic info"], ["attendance", "Attendance"], ["progress", "Progress report"], ["status", "Status"]],
  Admissions: [["code", "Application ID"], ["name", "Applicant"], ["course", "Course"], ["batch", "Batch"], ["appliedOn", "Applied"], ["status", "Status"]],
  "Batches & Classes": [["course", "Course"], ["name", "Batch"], ["feeAmount", "Course fee"], ["trainer", "Lead trainer"], ["schedule", "Schedule"], ["students", "Students"], ["status", "Status"]],
  "Class Attendance": [["name", "Student"], ["batch", "Batch"], ["date", "Date"], ["time", "Check-in"], ["status", "Attendance"]],
  "Ground Management": [["name", "Facility"], ["type", "Activity"], ["schedule", "Schedule"], ["capacity", "Capacity"], ["status", "Status"]],
  "Fees & Payments": [["name", "Student"], ["receiptNumber", "Receipt number"], ["description", "Description"], ["amount", "Amount"], ["date", "Date"], ["status", "Payment"]],
  "Teachers & Trainers": [["name", "Trainer"], ["role", "Role"], ["specialization", "Specialization"], ["batches", "Allocation"], ["status", "Status"]],
  Notes: [["name", "Notes title"], ["subject", "Subject"], ["attachment", "Attachment"], ["status", "Status"]],
  Examinations: [["name", "Examination"], ["subject", "Subject"], ["date", "Date & time"], ["duration", "Duration"], ["students", "Candidates"], ["status", "Status"]],
  "Results & Rankings": [["name", "Student"], ["score", "Score"], ["percentile", "Percentile"], ["batch", "Batch"], ["status", "Performance"]],
};

export const headings = {
  "Academy Connectors": ["Academy Connectors", ""],
  Courses: ["Courses", ""],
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
  Selection: ["Selection", ""],
};
