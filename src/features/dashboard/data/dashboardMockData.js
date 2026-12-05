export const dashboardMockData = {
  metrics: [
    { title: "Total students", value: "248", change: "+12.8%", caption: "vs. last month", icon: "users", tint: "green" },
    { title: "Attendance today", value: "92.4%", change: "+4.2%", caption: "vs. last week", icon: "attendance", tint: "blue" },
    { title: "Fee collection", value: "₹8.42L", change: "+8.1%", caption: "this month", icon: "wallet", tint: "amber" },
    { title: "Upcoming exams", value: "03", change: "Next · Dec 06", caption: "Weekly mock test", icon: "target", tint: "violet" },
  ],
  weeklyAverage: "92.4%",
  weeklyData: [
    { day: "Mon", attendance: 82, enrolments: 45 },
    { day: "Tue", attendance: 91, enrolments: 59 },
    { day: "Wed", attendance: 87, enrolments: 51 },
    { day: "Thu", attendance: 94, enrolments: 64 },
    { day: "Fri", attendance: 89, enrolments: 54 },
    { day: "Sat", attendance: 97, enrolments: 75 },
    { day: "Sun", attendance: 72, enrolments: 38 },
  ],
  checkInTimes: ["06:02", "06:05", "06:11", "06:14"],
  attendanceToday: { rate: "92%", total: 79, present: 73, absent: "06", trend: "4.2%" },
  upcomingExam: {
    month: "DEC",
    day: "06",
    name: "Weekly Mock Test · 08",
    schedule: "Sunday, 10:00 AM · 60 min",
    enrolled: "64 cadets enrolled",
  },
};
