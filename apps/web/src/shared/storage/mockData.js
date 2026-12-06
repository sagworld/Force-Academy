import { localDateKey } from "../utils/date.js";
export const sampleGroundDate = localDateKey(new Date());

export const initialData = {
  admissions: [
    { id: "ADM-1028", name: "Ishwar More", initials: "IM", color: "amber", course: "Army Police · 2026", date: "Today, 10:42 AM", status: "New", phone: "+91 98220 11223" },
    { id: "ADM-1027", name: "Ritika Gaikwad", initials: "RG", color: "rose", course: "Army Police · 2026", date: "Today, 09:18 AM", status: "Reviewing", phone: "+91 97110 22334" },
  ],
  attendance: [
    { id: "ATT-01", studentId: "STU-2401", name: "Aarav Patil", batch: "Alpha Morning", date: "2026-12-03", time: "06:02 AM", status: "Present" },
    { id: "ATT-02", studentId: "STU-2402", name: "Sneha Jadhav", batch: "Bravo Evening", date: "2026-12-03", time: "05:28 PM", status: "Present" },
    { id: "ATT-03", studentId: "STU-2403", name: "Rohan Deshmukh", batch: "Alpha Morning", date: "2026-12-03", time: "06:15 AM", status: "Late" },
    { id: "ATT-04", studentId: "STU-2404", name: "Pooja Shinde", batch: "Charlie Weekend", date: "2026-12-03", time: "—", status: "Absent" },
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
    { id: 1, name: "Veer Defence Academy", subtitle: "Training the next generation of India's finest", address: "Shivaji Nagar, Pune, Maharashtra 411005", phone: "+91 20 4123 4567", email: "hello@veeracademy.in" },
  ],
};
