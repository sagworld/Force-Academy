import { describe, expect, it } from "vitest";
import { courseMapper } from "../apps/web/src/features/courses/mappers/courseMapper.js";
import { batchMapper } from "../apps/web/src/features/batches/mappers/batchMapper.js";
import { studentMapper } from "../apps/web/src/features/students/mappers/studentMapper.js";
import { attendanceMapper } from "../apps/web/src/features/attendance/mappers/attendanceMapper.js";
import { trainerMapper } from "../apps/web/src/features/trainers/mappers/trainerMapper.js";
import { groundMapper } from "../apps/web/src/features/ground-management/mappers/groundMapper.js";
import { noticeMapper } from "../apps/web/src/features/notices/mappers/noticeMapper.js";
import { timetableMapper } from "../apps/web/src/features/timetable/mappers/timetableMapper.js";

describe("master-data DTO mappers", () => {
  it("converts course rupees to paise and back", () => {
    expect(courseMapper.toApi({ name: "Cadet", feeAmount: 1250.5 })).toEqual({
      name: "Cadet",
      defaultFeePaise: 125050,
    });
    expect(courseMapper.fromApi({ id: "crs_1", defaultFeePaise: 125050 }).feeAmount).toBe(1250.5);
  });

  it("converts batch fee and keeps relation ids with DTO display names", () => {
    const mapped = batchMapper.fromApi({
      id: "bat_1",
      courseId: "crs_1",
      courseName: "Cadet",
      trainerId: "trn_1",
      trainerName: "A. Trainer",
      feePaise: 120000,
    });
    expect(mapped).toMatchObject({
      courseId: "crs_1",
      course: "Cadet",
      trainerId: "trn_1",
      trainer: "A. Trainer",
      feeAmount: 1200,
    });
    expect(batchMapper.toApi(mapped)).toMatchObject({
      courseId: "crs_1",
      trainerId: "trn_1",
      feePaise: 120000,
    });
    expect(batchMapper.toApi(mapped)).not.toHaveProperty("courseName");
  });

  it("sends student relation ids without client-owned PRNs or display fields", () => {
    expect(studentMapper.toApi({
      id: "stu_1",
      prn: "SCA0001",
      name: "A. Student",
      courseId: "crs_1",
      courseName: "Cadet",
      batchId: "bat_1",
      batchName: "Morning",
    })).toEqual({
      name: "A. Student",
      courseId: "crs_1",
      batchId: "bat_1",
    });
  });

  it("omits legacy student attendance display values and maps attendance API names", () => {
    expect(studentMapper.fromStored({ id: "stu_1", name: "A. Student", attendance: "93%" }))
      .not.toHaveProperty("attendance");
    expect(studentMapper.toStored({ id: "stu_1", attendance: "93%" }))
      .not.toHaveProperty("attendance");
    expect(attendanceMapper.fromApi({
      id: "att_1",
      studentId: "stu_1",
      studentName: "A. Student",
      batchId: "bat_1",
      batchName: "Morning",
      date: "2026-01-15",
      status: "Late",
    })).toMatchObject({
      id: "att_1",
      studentId: "stu_1",
      name: "A. Student",
      batchId: "bat_1",
      batch: "Morning",
      status: "Late",
    });
  });

  it("maps trainer login IDs and facility schedule fields to API DTOs", () => {
    expect(trainerMapper.toApi({
      name: "A. Trainer",
      loginId: "trainer.a",
      role: "Coach",
      status: "On duty",
    })).toEqual({
      name: "A. Trainer",
      loginId: "trainer.a",
      status: "On duty",
      roleTitle: "Coach",
      color: "sage",
    });
    expect(groundMapper.toApi({
      name: "North ground",
      type: "Training",
      schedule: "Daily",
      capacity: "40",
      status: "Available",
    })).toEqual({
      name: "North ground",
      type: "Training",
      capacity: "40",
      status: "Available",
      scheduleText: "Daily",
    });
  });

  it("maps notice audience and timetable display fields while retaining ids", () => {
    expect(noticeMapper.toApi({
      name: "Holiday",
      description: "Closed",
      audienceType: "batch",
      batchId: "bat_1",
      date: "2026-01-02",
      status: "Published",
    })).toEqual({
      description: "Closed",
      audienceType: "batch",
      batchId: "bat_1",
      status: "Published",
      title: "Holiday",
      publishedOn: "2026-01-02",
    });
    expect(timetableMapper.fromApi({
      batchId: "bat_1",
      batchName: "Morning",
      trainerId: "trn_1",
      trainerName: "A. Trainer",
      title: "Drill",
      dayOfWeek: "Monday",
    })).toMatchObject({
      batchId: "bat_1",
      batch: "Morning",
      trainerId: "trn_1",
      trainer: "A. Trainer",
      name: "Drill",
      day: "Monday",
    });
  });
});
