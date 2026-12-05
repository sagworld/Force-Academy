import { localDateKey } from "../utils/date.js";
export const sampleGroundDate = localDateKey(new Date());

export const initialData = {
  accounts: { adminPassword: "Admin@123" },
  notices: [
    { id: "NTC-001", name: "Ground practice at 5:00 PM", description: "All cadets must report at the Main Parade Ground with sports shoes.", date: "04 Dec 2026", audience: "All students", status: "Published" },
    { id: "NTC-002", name: "Weekly mock test", description: "Weekly Mock Test 08 will begin at 10:00 AM. Carry your hall ticket.", date: "06 Dec 2026", audience: "All batches", status: "Published" },
  ],
  students: [
    { id: "STU-2401", name: "Aarav Patil", initials: "AP", color: "sage", course: "Army Police · 2025", batch: "Alpha Morning", status: "Active", attendance: "94%", phone: "+91 98765 43210" },
    { id: "STU-2402", name: "Sneha Jadhav", initials: "SJ", color: "rose", course: "Army Police · 2025", batch: "Bravo Evening", status: "Active", attendance: "89%", phone: "+91 97654 32109" },
    { id: "STU-2403", name: "Rohan Deshmukh", initials: "RD", color: "blue", course: "Army Police · 2025", batch: "Alpha Morning", status: "Active", attendance: "97%", phone: "+91 96543 21098" },
    { id: "STU-2404", name: "Pooja Shinde", initials: "PS", color: "amber", course: "Army Police · 2025", batch: "Charlie Weekend", status: "Fee due", attendance: "78%", phone: "+91 95432 10987" },
    { id: "STU-2405", name: "Omkar Kulkarni", initials: "OK", color: "violet", course: "Army Police · 2026", batch: "Bravo Evening", status: "Active", attendance: "91%", phone: "+91 94321 09876" },
    { id: "STU-2406", name: "Kavya Pawar", initials: "KP", color: "teal", course: "Army Police · 2026", batch: "Alpha Morning", status: "Active", attendance: "96%", phone: "+91 93210 98765" },
    { id: "STU-2407", name: "Sanket Bhosale", initials: "SB", color: "blue", course: "Army Police · 2025", batch: "Alpha Morning", status: "Active", attendance: "0%", phone: "+91 96000 33445" },
  ],
  admissions: [
    { id: "ADM-1028", name: "Ishwar More", initials: "IM", color: "amber", course: "Army Police · 2026", date: "Today, 10:42 AM", status: "New", phone: "+91 98220 11223" },
    { id: "ADM-1027", name: "Ritika Gaikwad", initials: "RG", color: "rose", course: "Army Police · 2026", date: "Today, 09:18 AM", status: "Reviewing", phone: "+91 97110 22334" },
  ],
  batches: [
    { id: "BAT-01", name: "Alpha Morning", course: "Army Police · 2025", trainer: "Vikram Singh", schedule: "Mon – Sat · 6:00 AM", students: "32 / 40", status: "In progress" },
    { id: "BAT-02", name: "Bravo Evening", course: "Army Police · 2025", trainer: "Priya Kulkarni", schedule: "Mon – Sat · 5:30 PM", students: "28 / 35", status: "In progress" },
    { id: "BAT-03", name: "Charlie Weekend", course: "Army Police · 2026", trainer: "Rahul Patil", schedule: "Sat – Sun · 7:00 AM", students: "19 / 25", status: "In progress" },
  ],
  timetable: [
    { id: "TMT-001", name: "Physical training", activityType: "Physical training", batch: "Alpha Morning", day: "Monday", startTime: "06:00", endTime: "07:00", location: "Main Parade Ground", trainer: "Vikram Singh", status: "Scheduled" },
    { id: "TMT-002", name: "Ground practice", activityType: "Ground practice", batch: "Alpha Morning", day: "Monday", startTime: "07:15", endTime: "08:15", location: "Sprint Track", trainer: "Vikram Singh", status: "Scheduled" },
    { id: "TMT-003", name: "Theory class", activityType: "Theory class", batch: "Alpha Morning", day: "Monday", startTime: "09:00", endTime: "10:00", location: "Classroom 1", trainer: "Priya Kulkarni", status: "Scheduled" },
    { id: "TMT-004", name: "Weekly mock test", activityType: "Exam", batch: "Alpha Morning", day: "Sunday", startTime: "10:00", endTime: "11:00", location: "Main Hall", trainer: "Priya Kulkarni", status: "Scheduled" },
  ],
  attendance: [
    { id: "ATT-01", studentId: "STU-2401", name: "Aarav Patil", batch: "Alpha Morning", date: "2026-12-03", time: "06:02 AM", status: "Present" },
    { id: "ATT-02", studentId: "STU-2402", name: "Sneha Jadhav", batch: "Bravo Evening", date: "2026-12-03", time: "05:28 PM", status: "Present" },
    { id: "ATT-03", studentId: "STU-2403", name: "Rohan Deshmukh", batch: "Alpha Morning", date: "2026-12-03", time: "06:15 AM", status: "Late" },
    { id: "ATT-04", studentId: "STU-2404", name: "Pooja Shinde", batch: "Charlie Weekend", date: "2026-12-03", time: "—", status: "Absent" },
  ],
  grounds: [
    { id: "GRD-01", name: "Main Parade Ground", type: "Physical training", schedule: "6:00 – 9:00 AM", capacity: "40 cadets", status: "Available" },
    { id: "GRD-02", name: "Sprint Track", type: "Running & endurance", schedule: "5:30 – 8:30 AM", capacity: "25 cadets", status: "In use" },
    { id: "GRD-03", name: "Indoor Training Hall", type: "Drill & theory", schedule: "4:00 – 7:00 PM", capacity: "30 cadets", status: "Available" },
  ],
  groundLogs: [
    { id: "GL-2401", studentId: "STU-2401", name: "Aarav Patil", batch: "Alpha Morning", date: sampleGroundDate, runs: [{ id: "GL-2401-R100", distanceMeters: 100, timeSeconds: 16.8 }, { id: "GL-2401-R1600", distanceMeters: 1600, timeSeconds: 378 }], shotPutThrows: [{ id: "GL-2401-S1", distanceMeters: 6.4 }, { id: "GL-2401-S2", distanceMeters: 6.1 }, { id: "GL-2401-S3", distanceMeters: 6.6 }], otherActivities: [{ id: "GL-2401-A1", name: "Push-ups", details: "30 reps" }], notes: "" },
    { id: "GL-2402", studentId: "STU-2402", name: "Sneha Jadhav", batch: "Bravo Evening", date: sampleGroundDate, runs: [{ id: "GL-2402-R100", distanceMeters: 100, timeSeconds: 18.2 }, { id: "GL-2402-R1600", distanceMeters: 1600, timeSeconds: 405 }], shotPutThrows: [{ id: "GL-2402-S1", distanceMeters: 5.1 }, { id: "GL-2402-S2", distanceMeters: 5.4 }], otherActivities: [], notes: "" },
    { id: "GL-2403", studentId: "STU-2403", name: "Rohan Deshmukh", batch: "Alpha Morning", date: sampleGroundDate, runs: [{ id: "GL-2403-R100", distanceMeters: 100, timeSeconds: 15.9 }, { id: "GL-2403-R1600", distanceMeters: 1600, timeSeconds: 360 }], shotPutThrows: [{ id: "GL-2403-S1", distanceMeters: 7 }, { id: "GL-2403-S2", distanceMeters: 6.7 }, { id: "GL-2403-S3", distanceMeters: 7.2 }], otherActivities: [], notes: "" },
    { id: "GL-2405", studentId: "STU-2405", name: "Omkar Kulkarni", batch: "Bravo Evening", date: sampleGroundDate, runs: [{ id: "GL-2405-R100", distanceMeters: 100, timeSeconds: 19 }, { id: "GL-2405-R1600", distanceMeters: 1600, timeSeconds: 435 }], shotPutThrows: [{ id: "GL-2405-S1", distanceMeters: 5.8 }, { id: "GL-2405-S2", distanceMeters: 5.4 }], otherActivities: [], notes: "" },
    { id: "GL-2406", studentId: "STU-2406", name: "Kavya Pawar", batch: "Alpha Morning", date: sampleGroundDate, runs: [{ id: "GL-2406-R100", distanceMeters: 100, timeSeconds: 16.3 }, { id: "GL-2406-R1600", distanceMeters: 1600, timeSeconds: 370 }], shotPutThrows: [{ id: "GL-2406-S1", distanceMeters: 6.1 }, { id: "GL-2406-S2", distanceMeters: 6.5 }], otherActivities: [], notes: "" },
  ],
  groundTargets: { run100mMaxSeconds: null, run1600mMaxSeconds: null, shotPutMinMeters: null },
  payments: [
    { id: "INV-0812", name: "Aarav Patil", description: "Monthly tuition · Dec", amount: "₹4,500", date: "03 Dec 2026", status: "Paid" },
    { id: "INV-0811", name: "Sneha Jadhav", description: "Monthly tuition · Dec", amount: "₹4,500", date: "02 Dec 2026", status: "Paid" },
    { id: "INV-0810", name: "Pooja Shinde", description: "Monthly tuition · Dec", amount: "₹4,500", date: "01 Dec 2026", status: "Overdue" },
    { id: "INV-0809", name: "Omkar Kulkarni", description: "Registration fee", amount: "₹2,000", date: "30 Nov 2026", status: "Paid" },
  ],
  studentFees: {},
  feeQrCode: "",
  trainers: [
    { id: "TR-01", name: "Vikram Singh", initials: "VS", color: "sage", role: "Physical Training Instructor", specialization: "Endurance & Drill", batches: "2 batches", status: "On duty" },
    { id: "TR-02", name: "Priya Kulkarni", initials: "PK", color: "rose", role: "Academic Instructor", specialization: "General Knowledge", batches: "3 batches", status: "On duty" },
    { id: "TR-03", name: "Rahul Patil", initials: "RP", color: "blue", role: "Physical Training Instructor", specialization: "Running & Fitness", batches: "2 batches", status: "On leave" },
  ],
  notes: [],
  examinations: [
    { id: "EX-202", name: "Weekly Mock Test · 08", subject: "All subjects", date: "06 Dec 2026 · 10:00 AM", students: "64 enrolled", duration: "60 min", status: "Upcoming", questionCount: 3, questions: [
      { text: "Which of the following is the motto of the Indian Army?", options: ["Service Before Self", "Truth Alone Triumphs", "Touch the Sky with Glory", "Unity and Discipline"], answer: "Service Before Self" },
      { text: "The Constitution of India was adopted on which date?", options: ["15 August 1947", "26 November 1949", "26 January 1950", "2 October 1948"], answer: "26 November 1949" },
      { text: "Which river is known as the Dakshin Ganga?", options: ["Krishna", "Kaveri", "Godavari", "Narmada"], answer: "Godavari" },
    ] },
    { id: "EX-201", name: "General Knowledge · Nov", subject: "General Knowledge", date: "29 Nov 2026 · 10:00 AM", students: "58 submitted", duration: "45 min", status: "Completed" },
    { id: "EX-200", name: "Mathematics · Nov", subject: "Mathematics", date: "22 Nov 2026 · 10:00 AM", students: "61 submitted", duration: "45 min", status: "Completed" },
  ],
  results: [
    { id: "RK-01", name: "Rohan Deshmukh", initials: "RD", color: "blue", score: "94 / 100", percentile: "98.4%", batch: "Alpha Morning", status: "Excellent" },
    { id: "RK-02", name: "Kavya Pawar", initials: "KP", color: "teal", score: "91 / 100", percentile: "96.8%", batch: "Alpha Morning", status: "Excellent" },
    { id: "RK-03", name: "Aarav Patil", initials: "AP", color: "sage", score: "88 / 100", percentile: "93.2%", batch: "Alpha Morning", status: "Good" },
  ],
  profile: [
    { id: "PR-01", name: "Veer Defence Academy", subtitle: "Training the next generation of India's finest", address: "Shivaji Nagar, Pune, Maharashtra 411005", phone: "+91 20 4123 4567", email: "hello@veeracademy.in", status: "Verified" },
  ],
};
