import { getAttendanceForStudent } from "../../attendance/services/attendanceService.js";
import { getGroundLogs } from "../../ground-management/services/groundLogService.js";
import { listResults } from "../../results/services/resultService.js";
import { istDateKey } from "../../../../../../shared/dates.js";
import { apiClient } from "../../../services/apiClient.js";

const PAGE_SIZE = 100;
const PAGE_MARGIN = 14;
const LINE_HEIGHT = 4.5;

async function getAllStudentResults(studentId) {
  const results = [];
  let total = Infinity;
  for (let page = 1; results.length < total; page += 1) {
    const response = await listResults({ studentId, page, pageSize: PAGE_SIZE });
    results.push(...response.data);
    total = response.total;
    if (!response.data.length) break;
  }
  return results;
}

async function getAllStudentAttendance(studentId) {
  const attendance = [];
  for (let page = 1; ; page += 1) {
    const records = await getAttendanceForStudent(studentId, {
      page,
      pageSize: PAGE_SIZE,
      sort: "date:asc",
    });
    attendance.push(...records);
    if (records.length < PAGE_SIZE) break;
  }
  return attendance;
}

function getDateKey(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return value;
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) ? istDateKey(new Date(timestamp)) : null;
}

function formatRunTime(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return "—";
  if (value < 60) return `${value.toFixed(value % 1 ? 1 : 0)} s`;
  const minutes = Math.floor(value / 60);
  const remainder = (value % 60).toFixed(value % 1 ? 1 : 0).padStart(2, "0");
  return `${minutes}m ${remainder}s`;
}

function formatRunDistance(meters) {
  const value = Number(meters);
  if (!(value > 0)) return "";
  if (value === 5000) return "5 km";
  if (value === 10000) return "Long run";
  return `${value} m`;
}

function formatPerformanceValue(value, unit) {
  if (unit === "s") return formatRunTime(value);
  if (unit === "m") return `${Number(value).toFixed(Number.isInteger(Number(value)) ? 0 : 1)} m`;
  return `${Number(value).toFixed(0)}%`;
}

function getGroundPerformanceGroups(entries) {
  const groups = new Map();
  const addSample = (id, label, unit, lowerIsBetter, date, value) => {
    if (!Number.isFinite(value) || value <= 0) return;
    if (!groups.has(id)) groups.set(id, { id, label, unit, lowerIsBetter, samples: [] });
    groups.get(id).samples.push({ date, value });
  };

  entries.forEach((entry) => {
    (entry.runs || []).forEach((run) => {
      const time = Number(run.timeSeconds);
      if (!(time > 0)) return;
      const distance = Number(run.distanceMeters);
      const distanceLabel = formatRunDistance(distance);
      addSample(
        `run-${distance > 0 ? distance : "unknown"}`,
        ["Running", distanceLabel].filter(Boolean).join(" · "),
        "s",
        true,
        entry.date,
        time,
      );
    });
    (entry.shotPutThrows || []).forEach((attempt) => {
      const distance = Number(attempt.distanceMeters);
      if (!(distance > 0)) return;
      addSample("shot-put", "Shot put", "m", false, entry.date, distance);
    });
  });

  return [...groups.values()].map((group) => {
    const dailyMetrics = new Map();
    group.samples.forEach(({ date, value }) => {
      const current = dailyMetrics.get(date);
      if (!current) {
        dailyMetrics.set(date, { best: value, worst: value });
        return;
      }
      dailyMetrics.set(date, {
        best: group.lowerIsBetter ? Math.min(current.best, value) : Math.max(current.best, value),
        worst: group.lowerIsBetter ? Math.max(current.worst, value) : Math.min(current.worst, value),
      });
    });
    return {
      ...group,
      dailyMetrics,
      points: [...dailyMetrics.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([date, metrics]) => ({ date, label: date, value: metrics.best })),
    };
  }).sort((left, right) => {
    if (left.id === "shot-put") return 1;
    if (right.id === "shot-put") return -1;
    const distanceOrder = (group) => Number(group.id.slice(4)) || Number.MAX_SAFE_INTEGER;
    return distanceOrder(left) - distanceOrder(right);
  });
}

function formatMonth(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 15))
    .toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

function formatMonthShort(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 15))
    .toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
}

function groupByMonth(results, groundLogs, attendance) {
  const months = new Map();
  const addRecord = (date, section, record) => {
    const month = date?.slice(0, 7);
    if (!month) return;
    if (!months.has(month)) months.set(month, { tests: [], ground: [], attendance: [] });
    months.get(month)[section].push(record);
  };

  results.forEach((result) => {
    const date = getDateKey(result.createdAt);
    if (date) addRecord(date, "tests", { ...result, reportDate: date });
  });
  groundLogs.forEach((entry) => addRecord(entry.date, "ground", entry));
  attendance.forEach((record) => addRecord(record.date, "attendance", record));

  return [...months.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([month, records]) => ({ month, records }));
}

async function loadLogoDataUrl(url) {
  const imageBlob = await apiClient.get(url, { responseType: "blob" });
  const objectUrl = URL.createObjectURL(imageBlob);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Could not load the academy logo for the progress report."));
      image.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare the academy logo for the progress report.");
    context.drawImage(image, 0, 0);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function downloadStudentProgressReport(
  student,
  user,
  academyProfile = {},
  selectedMonth = istDateKey(new Date()).slice(0, 7),
) {
  if (!student?.id) throw new Error("Student ID is required to download a progress report.");
  if (!user) throw new Error("Your session has expired. Please sign in again.");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(selectedMonth)) {
    throw new Error("Please select a valid report month.");
  }

  const [results, groundLogs, attendance] = await Promise.all([
    getAllStudentResults(student.id),
    getGroundLogs(user, { studentId: student.id, sort: "date:asc" }),
    getAllStudentAttendance(student.id),
  ]);
  const months = groupByMonth(results, groundLogs, attendance)
    .filter(({ month }) => month === selectedMonth);
  const logoDataUrl = academyProfile.logo ? await loadLogoDataUrl(academyProfile.logo) : null;
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const academyName = academyProfile.name?.trim() || "Veer Defence Academy";
  let y = 58;

  function drawHeader(firstPage) {
    if (firstPage) {
      pdf.setFillColor(245, 249, 246);
      pdf.rect(0, 0, pageWidth, 47, "F");
      pdf.setFillColor(38, 99, 68);
      pdf.rect(0, 46, pageWidth, 1.5, "F");

      const textX = logoDataUrl ? 49 : PAGE_MARGIN;
      if (logoDataUrl) pdf.addImage(logoDataUrl, "PNG", PAGE_MARGIN, 8, 27, 27, undefined, "FAST");

      pdf.setTextColor(36, 76, 52);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(15);
      const nameLines = pdf.splitTextToSize(academyName, pageWidth - textX - PAGE_MARGIN);
      pdf.text(nameLines.slice(0, 2), textX, 15);

      let detailY = nameLines.length > 1 ? 23 : 21;
      if (academyProfile.subtitle) {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(76, 92, 81);
        const subtitleLines = pdf.splitTextToSize(
          academyProfile.subtitle,
          pageWidth - textX - PAGE_MARGIN,
        );
        const visibleSubtitleLines = subtitleLines.slice(0, 2);
        pdf.text(visibleSubtitleLines, textX, detailY);
        detailY += visibleSubtitleLines.length * 4.2 + 2;
      }

      const contactLines = [academyProfile.address, [academyProfile.phone, academyProfile.email]
        .filter(Boolean)
        .join("  | ")]
        .filter(Boolean);
      if (contactLines.length) {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7.5);
        pdf.setTextColor(90, 103, 93);
        contactLines.slice(0, 2).forEach((line, index) => {
          pdf.text(
            pdf.splitTextToSize(line, pageWidth - textX - PAGE_MARGIN).slice(0, 1),
            textX,
            Math.min(42, detailY + index * 4),
          );
        });
      }

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(13);
      pdf.setTextColor(36, 76, 52);
      pdf.text("STUDENT PROGRESS REPORT", PAGE_MARGIN, 55);
      y = 62;
      return;
    }

    pdf.setFillColor(38, 99, 68);
    pdf.rect(0, 0, pageWidth, 25, "F");
    if (logoDataUrl) pdf.addImage(logoDataUrl, "PNG", PAGE_MARGIN, 4, 17, 17, undefined, "FAST");
    const textX = logoDataUrl ? 36 : PAGE_MARGIN;
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.text(academyName, textX, 11, { maxWidth: pageWidth - textX - PAGE_MARGIN });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text(
      `Student progress report · ${student.name || "Student"}`,
      textX,
      18,
      { maxWidth: pageWidth - textX - PAGE_MARGIN },
    );
    y = 32;
  }

  function addPage() {
    pdf.addPage();
    drawHeader(false);
  }

  function ensureSpace(height) {
    if (y + height > pageHeight - 16) addPage();
  }

  function drawStudentSummary() {
    const items = [
      ["Student", student.name || "—"],
      ["PRN", student.prn || "—"],
      ["Course", student.courseName || student.course || "—"],
      ["Batch", student.batchName || student.batch || "—"],
    ];
    const gap = 3;
    const boxWidth = (pageWidth - PAGE_MARGIN * 2 - gap) / 2;
    const boxHeight = 14;

    items.forEach(([label, value], index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const x = PAGE_MARGIN + column * (boxWidth + gap);
      const boxY = y + row * (boxHeight + 2);
      pdf.setFillColor(248, 250, 248);
      pdf.setDrawColor(220, 229, 222);
      pdf.roundedRect(x, boxY, boxWidth, boxHeight, 1.5, 1.5, "FD");
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      pdf.setTextColor(104, 119, 108);
      pdf.text(label.toUpperCase(), x + 3, boxY + 4);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.5);
      pdf.setTextColor(47, 59, 50);
      pdf.text(pdf.splitTextToSize(String(value), boxWidth - 6).slice(0, 2), x + 3, boxY + 8.5);
    });
    y += boxHeight * 2 + 5;
  }

  function drawSection(title, headers, widths, rows) {
    ensureSpace(23);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10);
    pdf.setTextColor(38, 99, 68);
    pdf.text(title, PAGE_MARGIN, y + 4);
    y += 8;

    function drawTableHeader() {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.5);
      const headerLines = headers.map((header, index) => pdf.splitTextToSize(
        header,
        widths[index] - 4,
      ));
      const headerHeight = Math.max(8, Math.max(...headerLines.map((lines) => lines.length)) * 3.5 + 3);
      let x = PAGE_MARGIN;
      pdf.setFillColor(38, 99, 68);
      pdf.rect(PAGE_MARGIN, y, widths.reduce((sum, width) => sum + width, 0), headerHeight, "F");
      pdf.setTextColor(255, 255, 255);
      headerLines.forEach((lines, index) => {
        pdf.text(lines, x + 2, y + 3.5, { lineHeightFactor: 1.1 });
        x += widths[index];
      });
      y += headerHeight;
    }

    drawTableHeader();
    rows.forEach((row, rowIndex) => {
      const cellLines = row.map((cell, index) => pdf.splitTextToSize(
        String(cell ?? "—"),
        widths[index] - 4,
      ));
      const rowHeight = Math.max(...cellLines.map((lines) => lines.length)) * LINE_HEIGHT + 3;
      if (y + rowHeight > pageHeight - 16) {
        addPage();
        drawTableHeader();
      }

      let x = PAGE_MARGIN;
      const background = rowIndex % 2 === 0 ? [255, 255, 255] : [247, 250, 247];
      row.forEach((_, index) => {
        pdf.setFillColor(...background);
        pdf.setDrawColor(222, 230, 224);
        pdf.rect(x, y, widths[index], rowHeight, "FD");
        pdf.setFont("helvetica", index === 0 ? "bold" : "normal");
        pdf.setFontSize(8);
        pdf.setTextColor(index === 0 ? 53 : 64, index === 0 ? 76 : 75, index === 0 ? 59 : 66);
        pdf.text(cellLines[index], x + 2, y + 4, { lineHeightFactor: 1.15 });
        x += widths[index];
      });
      y += rowHeight;
    });
    y += 4;
  }

  const chartColors = [
    [35, 128, 79],
    [57, 112, 184],
    [218, 139, 43],
    [132, 85, 163],
    [37, 145, 153],
    [195, 79, 83],
  ];

  function drawChartCard(chart, x, chartY, cardWidth, cardHeight) {
    const color = chart.color;
    pdf.setFillColor(250, 252, 250);
    pdf.setDrawColor(220, 229, 222);
    pdf.roundedRect(x, chartY, cardWidth, cardHeight, 1.5, 1.5, "FD");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.5);
    pdf.setTextColor(47, 59, 50);
    pdf.text(chart.title, x + 3, chartY + 6, { maxWidth: cardWidth - 6 });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(6.5);
    pdf.setTextColor(104, 119, 108);
    pdf.text(chart.hint, x + 3, chartY + 10, { maxWidth: cardWidth - 6 });

    const plotX = x + 17;
    const plotY = chartY + 14;
    const plotWidth = cardWidth - 22;
    const plotHeight = 20;
    const values = chart.points.map((point) => point.value);
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    const padding = (maximum - minimum) * 0.1 || maximum * 0.1 || 1;
    const low = Math.max(0, minimum - padding);
    const high = maximum + padding;
    const displayTop = chart.lowerIsBetter ? low : high;
    const displayBottom = chart.lowerIsBetter ? high : low;

    pdf.setFontSize(5.5);
    pdf.setTextColor(104, 119, 108);
    pdf.text(formatPerformanceValue(displayTop, chart.unit), x + 2, plotY + 1);
    pdf.text(formatPerformanceValue(displayBottom, chart.unit), x + 2, plotY + plotHeight);
    pdf.setDrawColor(228, 235, 230);
    pdf.setLineWidth(0.2);
    [0, 0.5, 1].forEach((ratio) => {
      const gridY = plotY + plotHeight * ratio;
      pdf.line(plotX, gridY, plotX + plotWidth, gridY);
    });

    const pointCoordinates = chart.points.map((point, index) => {
      const xPosition = chart.points.length === 1
        ? plotX + plotWidth / 2
        : plotX + (plotWidth * index) / (chart.points.length - 1);
      const spread = high - low || 1;
      const progress = chart.lowerIsBetter
        ? (high - point.value) / spread
        : (point.value - low) / spread;
      return {
        x: xPosition,
        y: plotY + plotHeight * (1 - Math.min(1, Math.max(0, progress))),
      };
    });

    pdf.setDrawColor(...color);
    pdf.setFillColor(...color);
    pdf.setLineWidth(0.8);
    pointCoordinates.slice(1).forEach((point, index) => {
      const previous = pointCoordinates[index];
      pdf.line(previous.x, previous.y, point.x, point.y);
    });
    pointCoordinates.forEach((point) => pdf.circle(point.x, point.y, 0.8, "F"));

    const labelStep = Math.max(1, Math.ceil(chart.points.length / 5));
    chart.points.forEach((point, index) => {
      if (index % labelStep !== 0 && index !== chart.points.length - 1) return;
      const label = point.shortLabel || point.label.slice(5);
      const labelX = pointCoordinates[index].x;
      pdf.setFontSize(5.5);
      pdf.setTextColor(104, 119, 108);
      pdf.text(label, labelX, chartY + cardHeight - 3, { align: "center" });
    });
  }

  function drawProgressCharts(charts) {
    if (!charts.length) return;
    const gap = 6;
    const cardHeight = 44;
    const cardWidth = (tableWidth - gap) / 2;
    for (let index = 0; index < charts.length; index += 2) {
      ensureSpace(cardHeight + 4);
      const rowY = y;
      drawChartCard(charts[index], PAGE_MARGIN, rowY, cardWidth, cardHeight);
      if (charts[index + 1]) {
        drawChartCard(
          charts[index + 1],
          PAGE_MARGIN + cardWidth + gap,
          rowY,
          cardWidth,
          cardHeight,
        );
      }
      y += cardHeight + 4;
    }
  }

  drawHeader(true);
  drawStudentSummary();
  const tableWidth = pageWidth - PAGE_MARGIN * 2;

  const attendanceSummary = months.map(({ month, records }) => {
    const counts = records.attendance.reduce((total, record) => {
      const status = String(record.status || "").toLowerCase();
      if (status === "present") total.present += 1;
      else if (status === "late") total.late += 1;
      else if (status === "absent" || status === "leave") total.notPresent += 1;
      return total;
    }, { present: 0, late: 0, notPresent: 0 });
    const total = records.attendance.length;
    return {
      month,
      ...counts,
      total,
      attendedPercentage: total ? ((counts.present + counts.late) / total) * 100 : 0,
    };
  }).filter((summary) => summary.total > 0);

  const attendanceRows = attendanceSummary.length
    ? attendanceSummary.map((summary) => [
      formatMonth(summary.month),
      summary.present,
      summary.late,
      summary.notPresent,
      `${summary.attendedPercentage.toFixed(0)}%`,
      summary.total,
    ])
    : [["No attendance records are available.", "—", "—", "—", "—", "—"]];
  drawSection(
    "Monthly attendance summary",
    ["Month", "Present", "Late", "Absent / leave", "Attendance rate", "Sessions"],
    [50, 34, 30, 42, 48, tableWidth - 204],
    attendanceRows,
  );
  drawProgressCharts(attendanceSummary.length
    ? [{
      title: "Attendance progress",
      hint: "Attended sessions = Present + Late",
      unit: "%",
      lowerIsBetter: false,
      color: chartColors[0],
      points: attendanceSummary.map((summary) => ({
        label: summary.month,
        shortLabel: formatMonthShort(summary.month),
        value: summary.attendedPercentage,
      })),
    }]
    : []);

  if (!months.length) {
    drawSection("Monthly activity", ["Information"], [tableWidth], [
      [`No test or ground training records are available for ${formatMonth(selectedMonth)}.`],
    ]);
  }

  months.forEach(({ month, records }) => {
    ensureSpace(15);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.setTextColor(47, 59, 50);
    pdf.text(formatMonth(month), PAGE_MARGIN, y + 5);
    y += 10;

    if (records.tests.length) {
      const eventNames = [...new Set(records.tests.map((result) => (
        [result.examTitle || "Test", result.subject].filter(Boolean).join(" · ")
      )))];
      const eventValues = new Map();
      const dailyScores = new Map();
      records.tests.forEach((result) => {
        const eventName = [result.examTitle || "Test", result.subject].filter(Boolean).join(" · ");
        const date = result.reportDate;
        const parsedPercentage = result.percentage == null || result.percentage === ""
          ? Number.NaN
          : Number(result.percentage);
        const scoreValue = Number(result.score);
        const totalValue = Number(result.total);
        const percentage = Number.isFinite(parsedPercentage)
          ? parsedPercentage
          : Number.isFinite(scoreValue) && totalValue > 0
            ? (scoreValue / totalValue) * 100
            : null;
        const score = percentage == null
          ? `${result.score ?? "—"} / ${result.total ?? "—"}`
          : `${percentage.toFixed(0)}%`;
        const rank = Number(result.rank) > 0 ? ` (#${result.rank})` : "";
        const key = `${date}\u0000${eventName}`;
        eventValues.set(key, [...(eventValues.get(key) || []), `${score}${rank}`]);
        if (percentage != null) {
          dailyScores.set(date, [...(dailyScores.get(date) || []), percentage]);
        }
      });

      const testDates = [...new Set(records.tests.map((result) => result.reportDate))]
        .sort((left, right) => left.localeCompare(right));
      const testRows = testDates.map((date) => [
        date,
        ...eventNames.map((eventName) => (
          eventValues.get(`${date}\u0000${eventName}`)?.join("; ") || "—"
        )),
      ]);
      const dateWidth = 27;
      const eventWidth = (tableWidth - dateWidth) / eventNames.length;
      drawSection(
        "Tests & examinations · event by date",
        ["Date", ...eventNames],
        [dateWidth, ...eventNames.map(() => eventWidth)],
        testRows,
      );

      const testScorePoints = [...dailyScores.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([date, scores]) => ({
          label: date,
          value: scores.reduce((sum, score) => sum + score, 0) / scores.length,
        }));
      drawProgressCharts(testScorePoints.length
        ? [{
          title: "Test score progress",
          hint: "Average score for each test date",
          unit: "%",
          lowerIsBetter: false,
          color: chartColors[1],
          points: testScorePoints,
        }]
        : []);
    } else {
      drawSection("Tests & examinations", ["Information"], [tableWidth], [
        ["No test or examination records this month."],
      ]);
    }

    if (records.ground.length) {
      const groups = getGroundPerformanceGroups(records.ground);
      const trainingDates = [...new Set(records.ground.map((entry) => entry.date).filter(Boolean))]
        .sort((left, right) => left.localeCompare(right));

      if (groups.length) {
        const groundRows = trainingDates.map((date) => [
          date,
          ...groups.map((group) => {
            const metrics = group.dailyMetrics.get(date);
            return metrics
              ? `Best ${formatPerformanceValue(metrics.best, group.unit)}\nWorst ${formatPerformanceValue(metrics.worst, group.unit)}`
              : "—";
          }),
        ]);
        const dateWidth = 27;
        const eventWidth = (tableWidth - dateWidth) / groups.length;
        drawSection(
          "Ground events · date by event",
          ["Date", ...groups.map((group) => group.label)],
          [dateWidth, ...groups.map(() => eventWidth)],
          groundRows,
        );
        drawProgressCharts(groups.map((group, index) => ({
          title: group.label,
          hint: group.lowerIsBetter ? "Lower time is better" : "Higher distance is better",
          unit: group.unit,
          lowerIsBetter: group.lowerIsBetter,
          color: chartColors[index % chartColors.length],
          points: group.points,
        })));
      } else {
        drawSection("Ground events · date by event", ["Date", "Progress"], [27, tableWidth - 27], [
          ...trainingDates.map((date) => [date, "No measured running or shot put result."]),
        ]);
      }

      const additionalActivityRows = records.ground.flatMap((entry) => {
        const rows = (entry.otherActivities || [])
          .filter((activity) => activity.name || activity.details)
          .map((activity) => [
            entry.date || "—",
            activity.name || "Other activity",
            activity.details || "—",
          ]);
        if (entry.notes) rows.push([entry.date || "—", "Session notes", entry.notes]);
        return rows;
      });
      if (additionalActivityRows.length) {
        drawSection(
          "Other activities & notes",
          ["Date", "Activity", "Details"],
          [27, 56, tableWidth - 83],
          additionalActivityRows,
        );
      }
    } else {
      drawSection("Ground training", ["Information"], [tableWidth], [
        ["No ground training records this month."],
      ]);
    }
    y += 2;
  });

  const pageCount = pdf.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(112, 124, 115);
    pdf.text(`Page ${page} of ${pageCount}`, pageWidth - PAGE_MARGIN, pageHeight - 8, { align: "right" });
  }

  const safeName = String(student.name || student.prn || "student")
    .normalize("NFKD")
    .replace(/[^\w-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    || "student";
  pdf.save(`${safeName}-progress-${selectedMonth}.pdf`);
}
