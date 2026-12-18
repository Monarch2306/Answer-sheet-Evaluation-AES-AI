# Windows manual run

Recommended: Docker Desktop + `RUN-WINDOWS.bat`.

Without Docker, open 3 terminals:

## Terminal 1 - AI/CV
cd ai-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8001

Tesseract OCR must be installed and available as `tesseract` in PATH.

## Terminal 2 - Java backend
cd backend
mvn spring-boot:run

The default local profile uses file-based H2, so PostgreSQL is not required for this mode.

## Terminal 3 - React
cd frontend
npm ci
npm run dev

Open http://localhost:5173

## Real demo flow
1. Register as Teacher.
2. Create an exam.
3. Add at least one question.
4. Add a rubric: model answer + concepts.
5. Upload `sample-data/sample_answer_sheet.png`.
6. Open the uploaded sheet.
7. Click `Run AI evaluation`.
8. Wait for OCR + segmentation + scoring.
9. Review marks, concepts, confidence and feedback.
10. Approve or override marks.
11. Open Analytics.

A rubric is required for a question to receive automatic marks.
