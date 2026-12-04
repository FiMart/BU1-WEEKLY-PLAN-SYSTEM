# คำขอถึงผู้ดูแลแอป Safety Training — บันทึกหลังอบรม · ยกเลิกพร้อมเหตุผล · ส่งกลับให้แก้ไข

จาก: แอป BU1 LabOps (แผนก BU1) · 4 ธ.ค. 2026 · ฐานข้อมูลกลาง `myvwibwbwktskmfqjoez`, schema `safety`

แอป BU1 LabOps ทำฝั่งของตัวเองเสร็จแล้วใน v4.88.0 – v4.89.0 ทั้งหมดใช้ตารางและคอลัมน์ที่มีอยู่แล้ว
ไม่ได้รัน SQL และไม่ได้แก้สิทธิ์ใด ๆ แต่มี 4 เรื่องที่ต้องให้ฝั่งแอป Safety Training ช่วย ด้านล่างนี้คือสิ่งที่ BU1 เขียนตอนนี้ และสิ่งที่ขอเพิ่ม

## 1. บันทึกหลังอบรม: อบรมแล้ว / ทำข้อสอบแล้ว (รายคน)

**ตอนนี้ BU1 ทำอย่างไร**
- ติ๊กได้เมื่อคำขออยู่ขั้น `scheduled` (ตั้งแต่วันอบรม), `awaiting_card` หรือ `completed`
- Planner ติ๊กได้ทุกคน ส่วนพนักงานติ๊กได้เฉพาะชื่อของตัวเอง
- ค่าที่ติ๊กเก็บในแอป BU1 เอง (`public.app_settings`, id `bu1wp_sftr:<request id>`)
- ทุกครั้งที่บันทึก BU1 จะเพิ่มแถวใน `safety.training_request_events`:
  - `action = 'attendance_updated'`
  - `detail` = ข้อความสรุป เช่น `อบรมแล้ว 3/4: ก, ข, ค · ทำข้อสอบแล้ว 2/4: ก, ข · ครั้งนี้ ✓ สอบ ข`
- ถ้าคอลัมน์ `action` ไม่รับค่านี้ (check constraint / enum: error 23514 หรือ 22P02) BU1 จะเขียนเป็น `action = 'people_updated'` แทน และขึ้นต้น `detail` ด้วย `[บันทึกอบรม / สอบ]`

**ขอเพิ่ม**
1. ให้คอลัมน์ `training_request_events.action` รับค่า `attendance_updated` (ถ้ามีการจำกัดค่าไว้) และให้แอป Safety แสดงบรรทัดนี้ในประวัติของคำขอ
2. ถ้าต้องการเป็นข้อมูลรายคนจริง ๆ ไม่ใช่แค่ข้อความ ขอเพิ่มคอลัมน์ใน `safety.request_people`:
   - `attended boolean`, `attended_at timestamptz`, `attended_by text`
   - `exam_done boolean`, `exam_done_at timestamptz`, `exam_done_by text`

   พร้อมสิทธิ์ (RLS) ให้สมาชิกแผนกเจ้าของคำขอ update เฉพาะ 6 คอลัมน์นี้ได้

   เมื่อเพิ่มแล้วแจ้ง BU1 แล้ว BU1 จะเขียนลงคอลัมน์เหล่านี้ด้วย

## 2. ยกเลิกคำขอพร้อมเหตุผล

**ตอนนี้ BU1 ทำอย่างไร**
- เฉพาะ Planner ยกเลิกได้ ทุกขั้นก่อน `completed` คือ `requested`, `draft`, `booking_sent`, `scheduled` และ `awaiting_card`
- ต้องใส่เหตุผลทุกครั้ง
- BU1 เขียน 2 อย่าง:
  - `training_requests.status = 'cancelled'`
  - `training_request_events` แถว `action = 'cancelled'`, `detail = 'เหตุผล: …'`

**ขอเพิ่ม**
1. ให้แอป Safety แสดง `detail` ของ event `cancelled` เป็นเหตุผลที่ยกเลิก
2. ถ้ายกเลิกตอนจองรอบหรือนัดอบรมไปแล้ว ให้แจ้งเจ้าหน้าที่ให้ยกเลิกรอบต่อ
3. (ไม่บังคับ) เพิ่มคอลัมน์ `training_requests.cancel_reason text` ถ้าต้องการเป็นช่องของตัวเอง แจ้งแล้ว BU1 จะเขียนลงด้วย
4. ยืนยันว่า RLS ให้แผนกเจ้าของคำขอเปลี่ยนสถานะเป็น `cancelled` ได้จากทุกขั้นข้างต้น ไม่ใช่เฉพาะ `requested`

## 3. ส่งกลับให้แก้ไข (แอป Safety → BU1 → ส่งใหม่)

**สิ่งที่ BU1 รออ่านอยู่แล้ว**
- สถานะใหม่ `training_requests.status = 'returned'` แสดงในแอป BU1 ว่า "ส่งกลับให้แก้ไข"
- สิ่งที่ต้องแก้ BU1 อ่านตามลำดับนี้ ใช้ค่าแรกที่มี:
  1. คอลัมน์ `training_requests.return_reason` (ถ้าเพิ่ม)
  2. `detail` ของ event ล่าสุดที่ `action = 'returned'`
  3. `training_requests.message_to_planer`
- ผู้ส่งกลับและวันที่ อ่านจาก `actor` / `created_at` ของ event นั้น หรือคอลัมน์ `returned_by` / `returned_at` (ถ้าเพิ่ม)

**เมื่อสถานะเป็น `returned` BU1 จะทำดังนี้**
1. แจ้ง Planner (กระดิ่งในแอป BU1) และแสดงในรายการคำขอจนกว่าจะส่งใหม่
2. Planner แก้รายชื่อได้: ลบ / เพิ่มแถวใน `request_people` + event `people_updated` (เหมือนขั้นเตรียมเอกสาร)
3. Planner แก้รายละเอียดได้: update คอลัมน์เดิมที่ BU1 เขียนตอนส่งคำขอ คือ `training_date`, `session`, `health_check_date`, `work_date`, `client_contact_name`, `client_contact_phone`, `client_contact_email`, `note` + event `action = 'details_updated'` (detail = รายการที่เปลี่ยน "ค่าเดิม → ค่าใหม่")
4. กด "ส่งใหม่" → `training_requests.status = 'requested'` + event `action = 'resubmitted'`, `detail` = ข้อความของ Planner ถึงเจ้าหน้าที่

**ขอเพิ่ม**
1. ให้สถานะ `training_requests.status` รับค่า `returned` (ถ้ามี check constraint / enum)
2. ปุ่ม "ส่งกลับให้แก้ไข" ในแอป Safety ที่ทำ 2 อย่าง:
   - ตั้ง `status = 'returned'`
   - เพิ่ม event `action = 'returned'`, `detail` = สิ่งที่ต้องแก้

   หรือใช้คอลัมน์ `return_reason`, `returned_at`, `returned_by` แทนก็ได้
3. ให้คอลัมน์ `action` รับค่า `returned`, `details_updated`, `resubmitted` และให้แอป Safety แสดงในประวัติ ถ้ารับไม่ได้ BU1 จะเขียน `people_updated` แทน โดยขึ้นต้น `detail` ด้วยชื่อเหตุการณ์ในวงเล็บ
4. RLS: ให้แผนกเจ้าของคำขอ
   - update คอลัมน์ในข้อ 3 ข้างบนได้ขณะสถานะเป็น `returned`
   - เปลี่ยนสถานะจาก `returned` เป็น `requested` ได้
   - ลบ / เพิ่ม `request_people` ของคำขอที่สถานะเป็น `returned` ได้
5. หลังจาก BU1 ส่งใหม่ (สถานะกลับเป็น `requested`) ให้คำขอกลับเข้าคิวของเจ้าหน้าที่ตามปกติ

## 4. ไฟล์แนบของคำขอ: หนังสือยินยอมอบรม / ไฟล์อื่น (v4.89.0)

**ตอนนี้ BU1 ทำอย่างไร**
- ฟอร์มขออบรมแนบไฟล์ / รูปได้ (ถ่ายจากกล้อง เลือกไฟล์ ลากวาง วางจากคลิปบอร์ด) รูปถูกย่อเป็น JPEG ด้านยาวไม่เกิน 2000 px ก่อนส่ง
- ไฟล์อัปโหลดไปที่ storage bucket `safety-docs` ที่ path `requests/<request id>/<uuid>-<ชื่อไฟล์>`
- แล้วเพิ่มแถวใน `safety.attachments`:
  - `request_id` = คำขอ, `kind = 'document'`
  - `emp_code`, `area_document_id`, `doc_type_id` = null
  - `note` = ประเภทไฟล์ · ชื่อคน (ถ้าเลือก) · ชื่อไฟล์ เช่น `หนังสือยินยอมอบรม - สมชาย ใจดี - consent.jpg`
- ถ้าเพิ่มแถวไม่สำเร็จ BU1 ลบไฟล์ที่อัปโหลดไปแล้วออกจาก storage
- แนบเพิ่มทีหลังได้ทุกขั้นก่อน `completed` / `cancelled`
- ลบได้เฉพาะไฟล์แนบทั่วไปข้างบน (ไม่ใช่เอกสารของพื้นที่ / รูปบัตร) และเฉพาะขณะสถานะ `requested`, `draft` หรือ `returned`: ลบแถวใน `attachments` (where `id` และ `request_id`) แล้วลบไฟล์ใน storage
- ทุกครั้งที่แนบเพิ่มหรือลบ BU1 เพิ่ม event `action = 'files_updated'`, `detail` = "แนบเพิ่ม: …" / "ลบไฟล์: …" (ถ้าไม่รับค่านี้ใช้ `people_updated` แทน ขึ้นต้น `[แนบไฟล์ / ลบไฟล์]`)

**ขอเพิ่ม**
1. ให้แอป Safety แสดงไฟล์เหล่านี้ในคำขอ (`kind = 'document'`, ไม่มี `area_document_id`) โดยใช้ `note` เป็นชื่อ
2. ให้คอลัมน์ `action` รับค่า `files_updated`
3. RLS / storage policy ให้แผนกเจ้าของคำขอ
   - insert แถว `attachments` ของคำขอตัวเอง และอัปโหลดไฟล์ใต้ `requests/<id>/` ได้ทุกขั้นก่อน `completed` / `cancelled`
   - delete แถว `attachments` ที่ `area_document_id` เป็น null และลบไฟล์ใต้ `requests/<id>/` ได้ ขณะสถานะ `requested`, `draft` หรือ `returned`
   - ถ้าลบไม่ได้ตอนนี้ BU1 จะขึ้นข้อความให้ผู้ใช้ติดต่อเจ้าหน้าที่ความปลอดภัย

## สิ่งที่ BU1 ไม่ได้ทำ
- ไม่ได้รัน SQL ไม่ได้สร้าง migration และไม่ได้แก้ RLS
- ไม่ได้เขียนคอลัมน์ที่ยังไม่มีในฐานข้อมูล (`return_reason`, `cancel_reason`, `attended` …) BU1 แค่อ่านถ้ามี

ติดต่อกลับ: ผู้ดูแลแอป BU1 LabOps
