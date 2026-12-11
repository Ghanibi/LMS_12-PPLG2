## Firestore connection (migration phase)

The Go backend can verify a Cloud Firestore connection at startup when
`FIRESTORE_ENABLED=true`. Configure these environment variables in the Vercel
backend service:

- `FIRESTORE_ENABLED=true`
- `FIREBASE_PROJECT_ID=lms-fabian` (optional if the service-account JSON includes
  the matching `project_id`)
- `FIREBASE_SERVICE_ACCOUNT_JSON`: the complete service-account JSON, stored as
  a private Vercel environment variable. Do not commit this value or expose it
  in frontend `VITE_` variables.

Create a Firestore database in the Firebase project and grant the service
account the required Firestore/Datastore access. The startup check performs a
read-only lookup and treats a missing health-check document as a successful
connection.

This is only the Firestore connection foundation. The existing controllers,
models, migrations, and seeders still use the MySQL-compatible SQL database, so
the Vercel backend must continue to receive its `DB_*` settings until each
feature has been migrated and verified. Do not disable the SQL database yet.

For the existing TiDB SQL connection on Vercel, set `DB_CA_CERT` to the CA PEM
contents (multiline PEM or escaped `\n` line breaks). This avoids relying on the
local `ca.pem` file, which is not present in the repository. `DB_CA_CERT_PATH`
remains supported for local development.

## Render backend deployment

The repository root `render.yaml` defines a Go web service in Singapore on
Render's Free plan. Free web services sleep after 15 minutes without traffic
and can take about a minute to wake; Render does not recommend them for
production workloads.

Create the service from the Render Blueprint and set these private environment
variables in its dashboard:

- `DB_HOST`
- `DB_USER`
- `DB_PASSWORD`
- `DB_CA_CERT`
- `FRONTEND_URL`

The blueprint sets `DB_PORT=4000`, `DB_NAME=school_management`, `DB_TLS=true`,
and `RUN_DB_INIT=false`. After deployment, set the frontend's `VITE_API_URL` to
the Render service URL and redeploy the frontend. Never put database
credentials in frontend variables or commit them to the repository.

## Proposed Firestore schema

This is a schema mapping only. No Laragon rows have been read or copied. Keep
the current SQL database as the source of truth until the API and its queries
have been migrated and tested.

| SQL table | Firestore path | Modeling notes |
| --- | --- | --- |
| `users` | `users/{userId}` | Account profile, role, and `authUid`; do not store password hashes here. |
| `education_levels` | `educationLevels/{levelId}` | Referenced by classes. |
| `classes` | `classes/{classId}` | Store `educationLevelId` and optional `homeroomTeacherId`. |
| `subjects` | `subjects/{subjectId}` | Reusable subject catalog. |
| `teachers` | `teachers/{teacherId}` | Store `userId`; avoid copying full user documents into this record. |
| `students` | `students/{studentId}` | Store `userId` and `classId`; protect personal/contact fields with rules. |
| `class_subjects` | `classSubjects/{classSubjectId}` | Link one class and subject; retain both reference IDs. |
| `teacher_subjects` | `teacherSubjects/{teacherSubjectId}` | Link teacher, subject, and class. |
| `class_schedules` | `classes/{classId}/schedules/{scheduleId}` | Use a deterministic slot ID for class + day + period. |
| `materials` | `materials/{materialId}` | Store `classSubjectId` and `teacherId`. |
| `assignments` | `assignments/{assignmentId}` | Store `classSubjectId` and `teacherId`. |
| `assignment_submissions` | `assignments/{assignmentId}/submissions/{submissionId}` | Store `studentId`; use a subcollection to avoid growing arrays. |
| `exams` | `exams/{examId}` | Store class-subject and teacher references. |
| `exam_questions` | `exams/{examId}/questions/{questionId}` | Keep answer keys server-only; never return them to student clients. |
| `exam_attempts` | `exams/{examId}/attempts/{studentId}` | Matches the current one-attempt-per-student constraint. |
| `exam_responses` | `exams/{examId}/attempts/{studentId}/responses/{questionId}` | One response per question in an attempt. |
| `exam_answers` | `examAnswers/{answerId}` | Reconcile with `exam_responses` before migration to avoid duplicate answer records. |
| `grades` | `grades/{gradeId}` | Store student, subject, and teacher references. |
| `announcements` | `announcements/{announcementId}` | Store optional `classId`, target role, and publish state. |
| `class_discussions` | `classes/{classId}/discussions/{discussionId}` | Store `authorId` and optional `parentId` for replies. |
| `class_attendances` | `classes/{classId}/attendance/{attendanceId}` | Deterministic ID from student + date enforces the current daily uniqueness rule. |
| `classroom_events` | `classes/{classId}/events/{eventId}` | Class-scoped events. |
| `homeroom_notes` | `classes/{classId}/homeroomNotes/{noteId}` | Sensitive student notes; restrict reads to authorized staff. |
| `notifications` | `users/{userId}/notifications/{notificationId}` | User-scoped; query by read state and creation time. |
| `academic_events` | `academicEvents/{eventId}` | School-wide calendar events. |
| `attachments` | `attachments/{attachmentId}` | Keep metadata in Firestore; store file bytes in Firebase Storage. |

During a migration, preserve each SQL primary key in a `legacyId` field and
keep references consistent. If existing API routes continue to use numeric IDs,
decimal SQL IDs can temporarily be used as Firestore document IDs. New records
should use string document IDs, with the API updated to accept them.

Firestore does not enforce SQL unique constraints. Enforce unique email,
student number, teacher number, and schedule-slot keys with deterministic key
documents and transactions. Use transactions for related multi-document
updates, keep unbounded lists in subcollections, and add composite indexes for
the actual filters/orderings used by each migrated endpoint.

Passwords belong in Firebase Authentication, not Firestore. Configure
Firestore security rules for client access; Admin SDK calls bypass those rules.
The current SQL-backed login and API remain unchanged until authentication and
each dependent feature are explicitly migrated.