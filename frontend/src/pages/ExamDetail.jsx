import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import api from '../api/client'
import { useAuth } from '../context/AuthContext.jsx'
import { ErrorState, LoadingState } from '../components/AsyncState.jsx'
import {
  SparklesIcon,
  DownloadIcon,
  SearchIcon,
  PlayIcon,
  CheckIcon,
  EditIcon,
  PaperclipIcon
} from '../components/Icons.jsx'

function QuestionRow({ question, onSaved, canEdit }) {
  const [open, setOpen] = useState(false)
  const [editQuestionOpen, setEditQuestionOpen] = useState(false)
  const [qForm, setQForm] = useState({
    questionNumber: String(question.questionNumber ?? ''),
    text: question.text || '',
    maxMarks: String(question.maxMarks ?? '')
  })
  const [qBusy, setQBusy] = useState(false)
  const [qError, setQError] = useState('')

  const [reference, setReference] = useState('')
  const [concepts, setConcepts] = useState('')
  const [minimum, setMinimum] = useState('0')
  const [loadingRubric, setLoadingRubric] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setQForm({
      questionNumber: String(question.questionNumber ?? ''),
      text: question.text || '',
      maxMarks: String(question.maxMarks ?? '')
    })
  }, [question.id, question.questionNumber, question.text, question.maxMarks])

  async function toggleRubricForm() {
    if (open) {
      setOpen(false)
      return
    }
    setError('')
    setOpen(true)
    if (question.hasRubric) {
      setLoadingRubric(true)
      try {
        const res = await api.get('/api/rubrics', { params: { questionId: question.id } })
        const rubric = res.data?.data
        if (rubric) {
          setReference(rubric.referenceAnswer || '')
          setMinimum(String(rubric.minRequiredConcepts ?? 0))
          setConcepts(
            (rubric.concepts || [])
              .map((c) => {
                const parts = [c.concept, c.weight ?? 1]
                if (c.required) parts.push('required')
                if (c.negative) parts.push('negative')
                return parts.join(', ')
              })
              .join('\n')
          )
        }
      } catch (cause) {
        setError(cause.message || 'Unable to load rubric details.')
      } finally {
        setLoadingRubric(false)
      }
    }
  }

  async function saveQuestion(event) {
    event.preventDefault()
    setQBusy(true)
    setQError('')
    try {
      await api.put(`/api/questions/${question.id}`, {
        questionNumber: Number(qForm.questionNumber),
        text: qForm.text,
        maxMarks: Number(qForm.maxMarks)
      })
      setEditQuestionOpen(false)
      onSaved()
    } catch (cause) {
      setQError(cause.message || 'Failed to update question.')
    } finally {
      setQBusy(false)
    }
  }

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const payload = {
        questionId: question.id,
        referenceAnswer: reference,
        concepts: concepts
          .split('\n')
          .filter(Boolean)
          .map((line) => {
            const parts = line.split(',').map((p) => p.trim())
            return {
              concept: parts[0],
              weight: parts[1] ? Number(parts[1]) : 1,
              required: parts.includes('required'),
              negative: parts.includes('negative')
            }
          }),
        minRequiredConcepts: Number(minimum) || 0
      }
      if (question.hasRubric) {
        await api.put('/api/rubrics', payload)
      } else {
        await api.post('/api/rubrics', payload)
      }
      setOpen(false)
      onSaved()
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="question-row" style={{ padding: '20px 0', borderTop: '1px solid var(--line)' }}>
      <div className="q-index" style={{ width: '42px', height: '42px', borderRadius: '12px' }}>
        Q{question.questionNumber}
      </div>
      <div className="q-body" style={{ flex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
          <div>
            <h4 style={{ margin: '0 0 6px', font: '700 16px Manrope', color: 'var(--text)' }}>{question.text}</h4>
            <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
              Allocated Weight: <b>{question.maxMarks} marks</b>
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {question.hasRubric && <span className="tag success">✓ RUBRIC CONFIGURED</span>}
            {canEdit && (
              <button
                type="button"
                className="ghost-btn"
                style={{ padding: '6px 12px', fontSize: '12px' }}
                onClick={() => setEditQuestionOpen((prev) => !prev)}
              >
                <EditIcon size={13} />
                <span>{editQuestionOpen ? 'Cancel' : 'Edit Question'}</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                className="ghost-btn"
                style={{ padding: '6px 12px', fontSize: '12px' }}
                onClick={toggleRubricForm}
              >
                {open ? 'Close Rubric' : question.hasRubric ? 'Edit Rubric' : '+ Define Rubric'}
              </button>
            )}
          </div>
        </div>

        {canEdit && editQuestionOpen && (
          <form
            onSubmit={saveQuestion}
            style={{
              marginTop: '14px',
              padding: '16px',
              borderRadius: '14px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--line)',
              display: 'grid',
              gap: '12px'
            }}
          >
            {qError && <div className="error-banner" style={{ marginBottom: 0 }}>{qError}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: '90px minmax(0, 1fr) 110px', gap: '12px' }}>
              <input
                type="number"
                min="1"
                placeholder="Q#"
                value={qForm.questionNumber}
                onChange={(e) => setQForm((prev) => ({ ...prev, questionNumber: e.target.value }))}
                required
              />
              <input
                type="text"
                placeholder="Question prompt or title..."
                value={qForm.text}
                onChange={(e) => setQForm((prev) => ({ ...prev, text: e.target.value }))}
                required
              />
              <input
                type="number"
                min="1"
                step="0.5"
                placeholder="Marks"
                value={qForm.maxMarks}
                onChange={(e) => setQForm((prev) => ({ ...prev, maxMarks: e.target.value }))}
                required
              />
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button className="btn-netflix-red" type="submit" disabled={qBusy} style={{ padding: '10px 18px', fontSize: '13px' }}>
                {qBusy ? 'Saving...' : 'Save Question'}
              </button>
              <button
                type="button"
                className="ghost-btn"
                style={{ padding: '10px 16px', fontSize: '13px' }}
                onClick={() => setEditQuestionOpen(false)}
                disabled={qBusy}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {question.hasRubric && (
          <div style={{ display: 'flex', gap: '16px', marginTop: '10px', fontSize: '11.5px', color: '#047857' }}>
            <span>✓ Reference Answer Model Set</span>
            <span>✓ Semantic LSA + Concept Keywords Active</span>
          </div>
        )}

        {canEdit && open && (
          <form
            onSubmit={save}
            style={{
              marginTop: '16px',
              padding: '18px',
              borderRadius: '14px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--line)',
              display: 'grid',
              gap: '14px'
            }}
          >
            {error && <div className="error-banner">{error}</div>}
            {loadingRubric ? (
              <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Loading rubric configuration...</div>
            ) : (
              <>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Model Reference Answer
                  </label>
                  <textarea
                    rows="3"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    style={{ width: '100%' }}
                    placeholder="Enter ideal solution text for semantic comparison..."
                    required
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Keywords & Concepts (One per line: concept, weight, [required/negative])
                  </label>
                  <textarea
                    rows="3"
                    value={concepts}
                    onChange={(e) => setConcepts(e.target.value)}
                    style={{ width: '100%' }}
                    placeholder={'photosynthesis, 1.5, required\nchloroplast, 1.0\nglucose, 1.0'}
                    required
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Minimum Required Concepts for Passing
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={minimum}
                    onChange={(e) => setMinimum(e.target.value)}
                    style={{ width: '120px' }}
                  />
                </div>

                <button className="btn-netflix-red" type="submit" disabled={busy} style={{ width: 'fit-content' }}>
                  {busy ? 'Saving Rubric...' : question.hasRubric ? 'Update Rubric Model' : 'Save Rubric Model'}
                </button>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  )
}

export default function ExamDetail() {
  const { examId } = useParams()
  const { user } = useAuth()
  const canEdit = ['TEACHER', 'ADMIN'].includes(user?.role)

  const [exam, setExam] = useState(null)
  const [questions, setQuestions] = useState([])
  const [sheets, setSheets] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [form, setForm] = useState({ n: '', text: '', marks: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [batchBusy, setBatchBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [editingExam, setEditingExam] = useState(false)
  const [examForm, setExamForm] = useState({ title: '', subject: '', examDate: '' })
  const [examEditBusy, setExamEditBusy] = useState(false)
  const [examNotice, setExamNotice] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [importFile, setImportFile] = useState(null)
  const [importBusy, setImportBusy] = useState(false)
  const importInputRef = useRef(null)

  const load = useCallback(() => {
    setLoading(true)
    setError('')
    Promise.all([
      api.get(`/api/exams/${examId}`),
      api.get('/api/questions', { params: { examId } }),
      api.get('/api/answer-sheets', { params: { examId } })
    ])
      .then(([examRes, qRes, sRes]) => {
        const loadedExam = examRes.data?.data
        setExam(loadedExam)
        if (loadedExam) {
          setExamForm({
            title: loadedExam.title || '',
            subject: loadedExam.subject || '',
            examDate: loadedExam.examDate || ''
          })
        }
        setQuestions(qRes.data?.data || [])
        setSheets(sRes.data?.data || [])
      })
      .catch((cause) => setError(cause.message || 'Unable to load assessment details.'))
      .finally(() => setLoading(false))
  }, [examId])

  useEffect(() => {
    load()
  }, [load])

  async function saveExamDetails(e) {
    e.preventDefault()
    setExamEditBusy(true)
    setError('')
    setExamNotice('')
    try {
      const res = await api.put(`/api/exams/${examId}`, {
        title: examForm.title,
        subject: examForm.subject,
        examDate: examForm.examDate || null
      })
      if (res.data?.data) {
        setExam(res.data.data)
      } else {
        load()
      }
      setEditingExam(false)
      setExamNotice('Exam details updated.')
    } catch (cause) {
      setError(cause.message || 'Failed to update exam details.')
    } finally {
      setExamEditBusy(false)
    }
  }

  async function handleImportPdf(e) {
    e.preventDefault()
    if (!importFile) {
      setError('Please choose a question paper PDF to import.')
      return
    }
    setImportBusy(true)
    setError('')
    setExamNotice('')
    try {
      const formData = new FormData()
      formData.append('file', importFile)
      const res = await api.post(`/api/exams/${examId}/import-pdf`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      const info = res.data?.data
      setImportOpen(false)
      setImportFile(null)
      setExamNotice(
        info
          ? `AI imported ${info.questionsCreated} question(s) and ${info.rubricsCreated} rubric(s) from PDF.`
          : 'Questions imported from PDF.'
      )
      load()
    } catch (cause) {
      setError(cause.message || 'Failed to import questions from PDF.')
    } finally {
      setImportBusy(false)
    }
  }

  async function addQuestion(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/api/questions', {
        examId: Number(examId),
        questionNumber: Number(form.n),
        text: form.text,
        maxMarks: Number(form.marks)
      })
      setForm({ n: '', text: '', marks: '' })
      load()
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleBatchEvaluate() {
    setBatchBusy(true)
    try {
      await api.post(`/api/evaluations/batch?examId=${examId}`)
      load()
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBatchBusy(false)
    }
  }

  async function handleExportCsv() {
    try {
      const res = await api.get(`/api/analytics/exam/${examId}/export?format=csv`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `exam_${examId}_report.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch (err) {
      setError(err.message || 'Export failed.')
    }
  }

  async function handleExportReport() {
    try {
      const res = await api.get(`/api/analytics/exam/${examId}/export?format=txt`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/plain' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `exam_${examId}_report.txt`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch (err) {
      setError(err.message || 'Export failed.')
    }
  }

  if (loading && !exam) return <LoadingState label="Loading assessment workspace..." className="detail-loading" />
  if (!exam) return <ErrorState title="Assessment unavailable" message={error} onRetry={load} />

  const filteredSheets = sheets.filter(
    (s) =>
      s.studentName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.originalFileName?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const totalAllocatedMarks = questions.reduce((sum, q) => sum + (Number(q.maxMarks) || 0), 0)

  return (
    <div className="exam-detail-page">
      {/* Header Banner */}
      <div
        className="netflix-billboard"
        style={{ minHeight: '260px', padding: '36px', marginBottom: '28px' }}
      >
        <div className="billboard-content">
          <div className="billboard-badge">
            <span>EXAMINATION ASSESSMENT</span>
          </div>
          <h1 className="billboard-title" style={{ fontSize: '38px', margin: '6px 0 10px' }}>
            {exam.title}
          </h1>
          <p className="billboard-desc" style={{ margin: '0 0 20px' }}>
            Subject: <b>{exam.subject}</b> · Total Marks: <b>{questions.length > 0 ? totalAllocatedMarks : (exam.totalMarks || 0)}</b> · Date: {exam.examDate || 'Ongoing'}
          </p>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {canEdit && (
              <button
                className="btn-netflix-red"
                onClick={handleBatchEvaluate}
                disabled={batchBusy}
                title="Evaluate all unprocessed submissions in parallel"
              >
                <SparklesIcon size={16} />
                <span>{batchBusy ? 'Evaluating Cohort...' : '⚡ Batch Evaluate All'}</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                className="btn-netflix-ghost"
                onClick={() => {
                  setExamNotice('')
                  setEditingExam((prev) => !prev)
                }}
              >
                <EditIcon size={16} />
                <span>{editingExam ? 'Close Edit' : 'Edit Exam'}</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                className="btn-netflix-ghost"
                onClick={() => {
                  setExamNotice('')
                  setImportOpen((prev) => !prev)
                }}
              >
                <SparklesIcon size={16} />
                <span>{importOpen ? 'Close PDF Import' : 'Import Questions PDF (AI)'}</span>
              </button>
            )}
            {canEdit && (
              <button className="btn-netflix-ghost" onClick={handleExportCsv}>
                <DownloadIcon size={16} />
                <span>Export CSV</span>
              </button>
            )}
            {canEdit && (
              <button className="btn-netflix-ghost" onClick={handleExportReport}>
                <DownloadIcon size={16} />
                <span>Export Report</span>
              </button>
            )}
            {canEdit && (
              <Link to="/upload" className="btn-netflix-ghost">
                <span>Upload Sheet →</span>
              </Link>
            )}
            <Link to={`/exams/${examId}/analytics`} className="btn-netflix-ghost">
              <span>Exam Analytics</span>
            </Link>
          </div>
        </div>
      </div>

      {examNotice && <div className="success-banner">{examNotice}</div>}
      {error && <div className="error-banner">{error}</div>}

      {canEdit && importOpen && (
        <div className="surface" style={{ borderRadius: '24px', marginBottom: '24px' }}>
          <div className="section-title" style={{ marginBottom: '16px' }}>
            <div>
              <span className="eyebrow">AI QUESTION PAPER IMPORT</span>
              <h2>Populate Questions &amp; Rubrics from PDF</h2>
            </div>
          </div>

          <form onSubmit={handleImportPdf} style={{ display: 'grid', gap: '16px' }}>
            <div
              className="pdf-dropzone"
              onClick={() => importInputRef.current?.click()}
            >
              <div style={{ color: 'var(--netflix-red)' }}>
                <PaperclipIcon size={24} />
              </div>
              <strong style={{ fontSize: '14px', color: 'var(--text)' }}>
                {importFile ? importFile.name : 'Click to select a question paper PDF'}
              </strong>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                AI will extract questions, marks, model answers, and rubric concepts into this exam.
              </span>
              <input
                ref={importInputRef}
                type="file"
                accept="application/pdf,.pdf"
                style={{ display: 'none' }}
                onChange={(e) => setImportFile(e.target.files?.[0] || null)}
              />
            </div>

            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="submit" className="lux-btn" disabled={importBusy || !importFile}>
                <SparklesIcon size={16} />
                <span>{importBusy ? 'Analyzing PDF…' : 'Analyze & Import Questions'}</span>
              </button>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setImportOpen(false)}
                disabled={importBusy}
              >
                Cancel
              </button>
              <a
                href="/samples/full-stack-development-sample-paper.pdf"
                download="full-stack-development-sample-paper.pdf"
                className="ghost-btn"
                style={{ marginLeft: 'auto', fontSize: '12px', padding: '8px 14px' }}
              >
                <DownloadIcon size={14} />
                <span>Sample FSD Paper (5 Qs)</span>
              </a>
            </div>
          </form>
        </div>
      )}

      {canEdit && editingExam && (
        <div className="surface" style={{ borderRadius: '24px', marginBottom: '24px' }}>
          <div className="section-title" style={{ marginBottom: '18px' }}>
            <div>
              <span className="eyebrow">EDIT ASSESSMENT</span>
              <h2>Update Exam Details</h2>
            </div>
          </div>

          <form onSubmit={saveExamDetails} className="exam-form-grid">
            <label className="full-span">
              Exam title
              <input
                value={examForm.title}
                onChange={(e) => setExamForm((prev) => ({ ...prev, title: e.target.value }))}
                required
              />
            </label>
            <label>
              Subject
              <input
                value={examForm.subject}
                onChange={(e) => setExamForm((prev) => ({ ...prev, subject: e.target.value }))}
                required
              />
            </label>
            <label>
              Exam date
              <input
                type="date"
                value={examForm.examDate}
                onChange={(e) => setExamForm((prev) => ({ ...prev, examDate: e.target.value }))}
              />
            </label>
            <div className="exam-form-actions">
              <button type="submit" className="lux-btn" disabled={examEditBusy}>
                {examEditBusy ? 'Saving…' : 'Save Changes'}
              </button>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setEditingExam(false)}
                disabled={examEditBusy}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Question Set & Rubrics */}
      <div className="surface" style={{ borderRadius: '24px', marginBottom: '24px' }}>
        <div className="section-title">
          <div>
            <span className="eyebrow">QUESTION BANK & RUBRIC ARCHITECTURE</span>
            <h2>Assessment Questions</h2>
          </div>
          <span className="tag success">{questions.length} DEFINED</span>
        </div>

        {canEdit && (
          <form
            onSubmit={addQuestion}
            style={{
              display: 'grid',
              gridTemplateColumns: '90px minmax(0, 1fr) 110px auto',
              gap: '12px',
              margin: '20px 0 24px',
              padding: '16px',
              background: 'var(--bg-subtle)',
              borderRadius: '16px',
              border: '1px solid var(--line)'
            }}
          >
            <input
              type="number"
              min="1"
              placeholder="Q#"
              value={form.n}
              onChange={(e) => setForm({ ...form, n: e.target.value })}
              required
            />
            <input
              type="text"
              placeholder="Question prompt or title..."
              value={form.text}
              onChange={(e) => setForm({ ...form, text: e.target.value })}
              required
            />
            <input
              type="number"
              min="1"
              step="0.5"
              placeholder="Marks"
              value={form.marks}
              onChange={(e) => setForm({ ...form, marks: e.target.value })}
              required
            />
            <button className="btn-netflix-red" type="submit" disabled={busy}>
              + Add
            </button>
          </form>
        )}

        <div className="question-list">
          {questions.map((q) => (
            <QuestionRow key={q.id} question={q} onSaved={load} canEdit={canEdit} />
          ))}
        </div>
      </div>

      {/* Submissions Table with Live Search */}
      <div className="surface" style={{ borderRadius: '24px' }}>
        <div className="section-title" style={{ marginBottom: '18px' }}>
          <div>
            <span className="eyebrow">COHORT EVIDENCE</span>
            <h2>Submitted Answer Sheets ({sheets.length})</h2>
          </div>

          <div style={{ position: 'relative', minWidth: '220px' }}>
            <input
              type="text"
              placeholder="Search student or file..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: '100%', paddingLeft: '36px', height: '38px', fontSize: '12px' }}
            />
            <span style={{ position: 'absolute', left: '12px', top: '10px', color: 'var(--text-muted)' }}>
              <SearchIcon size={16} />
            </span>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>File Reference</th>
                <th>Status</th>
                <th>OCR Confidence</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredSheets.length > 0 ? (
                filteredSheets.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <b style={{ color: 'var(--text)' }}>{s.studentName || 'Student'}</b>
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>{s.originalFileName}</td>
                    <td>
                      <span className={`tag ${s.status === 'PROCESSED' ? 'success' : 'danger'}`}>
                        {s.status}
                      </span>
                    </td>
                    <td>
                      {s.ocrConfidence ? `${Math.round(s.ocrConfidence * 100)}%` : '—'}
                    </td>
                    <td>
                      <Link
                        to={`/answer-sheets/${s.id}`}
                        className="btn-netflix-ghost"
                        style={{ padding: '6px 14px', fontSize: '12px' }}
                      >
                        Inspect & Grade →
                      </Link>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    No answer sheets found for this criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}