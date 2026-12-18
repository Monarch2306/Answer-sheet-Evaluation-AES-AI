import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/client'
import { DownloadIcon, EditIcon, PaperclipIcon, SearchIcon, SparklesIcon } from '../components/Icons.jsx'
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncState.jsx'

function formatDate(value) {
  if (!value) return 'No date set'
  return value
}

export default function ExamCreate() {
  const nav = useNavigate()
  const pdfInputRef = useRef(null)
  const [mode, setMode] = useState('manual') // 'manual' | 'pdf'

  const [f, setF] = useState({ title: '', subject: '', examDate: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  // AI PDF Exam Generator state
  const [pdfFile, setPdfFile] = useState(null)
  const [pdfDragging, setPdfDragging] = useState(false)
  const [pdfOverrides, setPdfOverrides] = useState({ title: '', subject: '', examDate: '' })
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfAction, setPdfAction] = useState('') // 'create' | 'preview' | 'confirm'
  const [pdfErr, setPdfErr] = useState('')
  const [preview, setPreview] = useState(null)

  const [exams, setExams] = useState([])
  const [loadingExams, setLoadingExams] = useState(true)
  const [examsErr, setExamsErr] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState({ title: '', subject: '', examDate: '' })
  const [editBusy, setEditBusy] = useState(false)
  const [editErr, setEditErr] = useState('')
  const [notice, setNotice] = useState('')

  const set = (k, v) => setF((prev) => ({ ...prev, [k]: v }))

  const loadExams = useCallback(() => {
    setLoadingExams(true)
    setExamsErr('')
    api.get('/api/exams')
      .then((res) => {
        const list = res.data?.data || []
        const sorted = [...list].sort((a, b) => (b.id || 0) - (a.id || 0))
        setExams(sorted)
      })
      .catch((cause) => setExamsErr(cause.message || 'Unable to load created exams.'))
      .finally(() => setLoadingExams(false))
  }, [])

  useEffect(() => {
    loadExams()
  }, [loadExams])

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const r = await api.post('/api/exams', { ...f, examDate: f.examDate || null })
      nav(`/exams/${r.data.data.id}`)
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  function handleSelectPdf(candidate) {
    setPdfErr('')
    setPreview(null)
    if (!candidate) return
    const isPdf = candidate.type === 'application/pdf' || candidate.name?.toLowerCase().endsWith('.pdf')
    if (!isPdf) {
      setPdfErr('Please select a valid PDF file (.pdf).')
      return
    }
    if (candidate.size > 25 * 1024 * 1024) {
      setPdfErr('PDF file exceeds the 25MB limit.')
      return
    }
    setPdfFile(candidate)
  }

  async function handleCreateFullExamFromPdf(e) {
    e.preventDefault()
    if (!pdfFile) {
      setPdfErr('Please upload a question paper PDF first.')
      return
    }
    setPdfBusy(true)
    setPdfAction('create')
    setPdfErr('')
    try {
      const formData = new FormData()
      formData.append('file', pdfFile)
      const params = {}
      if (pdfOverrides.title.trim()) params.title = pdfOverrides.title.trim()
      if (pdfOverrides.subject.trim()) params.subject = pdfOverrides.subject.trim()
      if (pdfOverrides.examDate) params.examDate = pdfOverrides.examDate

      const res = await api.post('/api/exams/from-pdf', formData, {
        params,
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      const createdId = res.data?.data?.exam?.id
      if (createdId) {
        nav(`/exams/${createdId}`)
      } else {
        loadExams()
      }
    } catch (cause) {
      setPdfErr(cause.message || 'AI could not generate the exam from the PDF.')
    } finally {
      setPdfBusy(false)
      setPdfAction('')
    }
  }

  async function handlePreviewPdf() {
    if (!pdfFile) {
      setPdfErr('Please upload a question paper PDF first.')
      return
    }
    setPdfBusy(true)
    setPdfAction('preview')
    setPdfErr('')
    try {
      const formData = new FormData()
      formData.append('file', pdfFile)
      const res = await api.post('/api/exams/analyze-pdf', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      const analyzed = res.data?.data
      if (analyzed) {
        setPreview({
          ...analyzed,
          title: pdfOverrides.title.trim() || analyzed.title || '',
          subject: pdfOverrides.subject.trim() || analyzed.subject || '',
          examDate: pdfOverrides.examDate || analyzed.examDate || ''
        })
      }
    } catch (cause) {
      setPdfErr(cause.message || 'Unable to analyze the uploaded PDF.')
    } finally {
      setPdfBusy(false)
      setPdfAction('')
    }
  }

  async function handleConfirmPreviewImport(e) {
    e.preventDefault()
    if (!preview || !preview.questions?.length) return
    setPdfBusy(true)
    setPdfAction('confirm')
    setPdfErr('')
    try {
      const res = await api.post('/api/exams/import', {
        title: preview.title,
        subject: preview.subject,
        examDate: preview.examDate || null,
        sourceType: preview.sourceType,
        warnings: preview.warnings || [],
        questions: preview.questions
      })
      const createdId = res.data?.data?.exam?.id
      if (createdId) {
        nav(`/exams/${createdId}`)
      } else {
        loadExams()
      }
    } catch (cause) {
      setPdfErr(cause.message || 'Failed to save AI-generated exam.')
    } finally {
      setPdfBusy(false)
      setPdfAction('')
    }
  }

  function updatePreviewQuestion(index, patch) {
    setPreview((prev) => ({
      ...prev,
      questions: prev.questions.map((q, idx) => (idx === index ? { ...q, ...patch } : q))
    }))
  }

  function startEdit(exam) {
    setEditingId(exam.id)
    setEditForm({
      title: exam.title || '',
      subject: exam.subject || '',
      examDate: exam.examDate || ''
    })
    setEditErr('')
    setNotice('')
  }

  function cancelEdit() {
    setEditingId(null)
    setEditErr('')
  }

  async function saveEdit(e, examId) {
    e.preventDefault()
    setEditBusy(true)
    setEditErr('')
    setNotice('')
    try {
      const res = await api.put(`/api/exams/${examId}`, {
        title: editForm.title,
        subject: editForm.subject,
        examDate: editForm.examDate || null
      })
      const updated = res.data?.data
      if (updated) {
        setExams((prev) => prev.map((item) => (item.id === examId ? updated : item)))
      } else {
        loadExams()
      }
      setEditingId(null)
      setNotice(`Updated "${editForm.title.trim()}" successfully.`)
    } catch (cause) {
      setEditErr(cause.message || 'Failed to update exam.')
    } finally {
      setEditBusy(false)
    }
  }

  const filteredExams = exams.filter((exam) => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return true
    return (
      exam.title?.toLowerCase().includes(q) ||
      exam.subject?.toLowerCase().includes(q) ||
      exam.teacherName?.toLowerCase().includes(q)
    )
  })

  return (
    <div className="narrow">
      <div className="eyebrow">ASSESSMENT STUDIO</div>
      <h1 className="page-title">Create an exam</h1>
      <p className="lead">
        Create an exam manually, upload a question paper PDF for AI to build the complete exam with rubrics, or manage created exams below.
      </p>

      <div className="surface form-surface">
        <div className="form-progress">
          <span className="active">01 Identity</span>
          <span className={mode === 'pdf' ? 'active' : ''}>02 Questions</span>
          <span className={mode === 'pdf' ? 'active' : ''}>03 Rubrics</span>
          <span>04 Evaluate</span>
        </div>

        <div className="mode-tabs" role="tablist" aria-label="Exam creation mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'manual'}
            className={`mode-tab ${mode === 'manual' ? 'active' : ''}`}
            onClick={() => setMode('manual')}
          >
            <span>Manual Setup</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'pdf'}
            className={`mode-tab ${mode === 'pdf' ? 'active' : ''}`}
            onClick={() => setMode('pdf')}
          >
            <SparklesIcon size={15} />
            <span>Upload Question Paper PDF (AI)</span>
          </button>
        </div>

        {mode === 'manual' ? (
          <>
            {err && <div className="error-banner">{err}</div>}
            <form onSubmit={submit} className="exam-form-grid">
              <label className="full-span">
                Exam title
                <input
                  value={f.title}
                  onChange={(e) => set('title', e.target.value)}
                  placeholder="e.g. DBATU Mid-Term — Computer Vision"
                  required
                />
              </label>

              <label>
                Subject
                <input
                  value={f.subject}
                  onChange={(e) => set('subject', e.target.value)}
                  placeholder="e.g. Artificial Intelligence & Data Science"
                  required
                />
              </label>

              <label>
                Exam date
                <input
                  type="date"
                  value={f.examDate}
                  onChange={(e) => set('examDate', e.target.value)}
                />
              </label>

              <div className="exam-form-actions">
                <button className="lux-btn" disabled={busy}>
                  {busy ? 'Creating…' : 'Create assessment →'}
                </button>
              </div>
            </form>
          </>
        ) : (
          <div>
            {pdfErr && <div className="error-banner">{pdfErr}</div>}

            <form onSubmit={handleCreateFullExamFromPdf} style={{ display: 'grid', gap: '18px' }}>
              <div
                className={`pdf-dropzone ${pdfDragging ? 'is-dragging' : ''}`}
                onClick={() => pdfInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  setPdfDragging(true)
                }}
                onDragLeave={() => setPdfDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setPdfDragging(false)
                  handleSelectPdf(e.dataTransfer.files?.[0])
                }}
              >
                <div style={{ color: 'var(--netflix-red)' }}>
                  <PaperclipIcon size={26} />
                </div>
                <strong style={{ fontSize: '15px', color: 'var(--text)' }}>
                  {pdfFile ? pdfFile.name : 'Drop your question paper PDF here, or click to browse'}
                </strong>
                <span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
                  {pdfFile
                    ? `Ready (${(pdfFile.size / 1024).toFixed(1)} KB) — AI will extract questions, marks, model answers & rubric concepts`
                    : 'Supports question papers with or without model answers (text or scanned PDF up to 25MB)'}
                </span>
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => handleSelectPdf(e.target.files?.[0])}
                />
              </div>

              <div className="exam-form-grid">
                <label className="full-span">
                  Exam title override (optional — AI detects from PDF)
                  <input
                    value={pdfOverrides.title}
                    onChange={(e) => setPdfOverrides((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="Leave blank to let AI detect from PDF header"
                  />
                </label>

                <label>
                  Subject override (optional)
                  <input
                    value={pdfOverrides.subject}
                    onChange={(e) => setPdfOverrides((prev) => ({ ...prev, subject: e.target.value }))}
                    placeholder="e.g. Full Stack Development"
                  />
                </label>

                <label>
                  Exam date (optional)
                  <input
                    type="date"
                    value={pdfOverrides.examDate}
                    onChange={(e) => setPdfOverrides((prev) => ({ ...prev, examDate: e.target.value }))}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <button type="submit" className="lux-btn" disabled={pdfBusy || !pdfFile}>
                  <SparklesIcon size={16} />
                  <span>
                    {pdfBusy && pdfAction === 'create'
                      ? 'Analyzing & Creating Full Exam…'
                      : 'Analyze PDF & Create Full Exam'}
                  </span>
                </button>

                <button
                  type="button"
                  className="ghost-btn"
                  disabled={pdfBusy || !pdfFile}
                  onClick={handlePreviewPdf}
                >
                  <span>
                    {pdfBusy && pdfAction === 'preview'
                      ? 'Analyzing PDF…'
                      : 'Preview AI Extraction'}
                  </span>
                </button>

                <a
                  href="/samples/full-stack-development-sample-paper.pdf"
                  download="full-stack-development-sample-paper.pdf"
                  className="ghost-btn"
                  style={{ marginLeft: 'auto', fontSize: '12.5px', padding: '10px 14px' }}
                >
                  <DownloadIcon size={14} />
                  <span>Sample FSD Paper (5 Qs + Answers)</span>
                </a>
              </div>
            </form>

            {preview && (
              <form onSubmit={handleConfirmPreviewImport} className="ai-preview-box">
                <div className="exam-list-header" style={{ marginBottom: 0 }}>
                  <div>
                    <span className="eyebrow">AI EXTRACTION PREVIEW · {preview.sourceType?.toUpperCase()}</span>
                    <h3 style={{ margin: 0, font: '800 18px Manrope, sans-serif', color: 'var(--text)' }}>
                      {preview.questions.length} Questions Detected · Total Marks:{' '}
                      {preview.questions.reduce((sum, q) => sum + (Number(q.maxMarks) || 0), 0)}
                    </h3>
                  </div>
                </div>

                {preview.warnings?.length > 0 && (
                  <div className="error-banner" style={{ marginBottom: 0, color: '#92400e', background: 'rgba(245, 158, 11, 0.12)', borderColor: 'rgba(245, 158, 11, 0.35)' }}>
                    {preview.warnings.join(' ')}
                  </div>
                )}

                <div className="exam-form-grid">
                  <label className="full-span">
                    Detected Exam Title
                    <input
                      value={preview.title}
                      onChange={(e) => setPreview((prev) => ({ ...prev, title: e.target.value }))}
                      required
                    />
                  </label>
                  <label>
                    Detected Subject
                    <input
                      value={preview.subject}
                      onChange={(e) => setPreview((prev) => ({ ...prev, subject: e.target.value }))}
                      required
                    />
                  </label>
                  <label>
                    Exam Date
                    <input
                      type="date"
                      value={preview.examDate || ''}
                      onChange={(e) => setPreview((prev) => ({ ...prev, examDate: e.target.value }))}
                    />
                  </label>
                </div>

                <div className="ai-preview-list">
                  {preview.questions.map((q, idx) => (
                    <div key={`${q.questionNumber}-${idx}`} className="ai-preview-item">
                      <div className="ai-preview-head">
                        <span className="tag success">Question {q.questionNumber}</span>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
                          Marks
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            value={q.maxMarks}
                            onChange={(e) => updatePreviewQuestion(idx, { maxMarks: Number(e.target.value) || 1 })}
                            style={{ width: '82px', padding: '6px 10px' }}
                            required
                          />
                        </label>
                      </div>

                      <textarea
                        rows="2"
                        value={q.text}
                        onChange={(e) => updatePreviewQuestion(idx, { text: e.target.value })}
                        style={{ width: '100%', fontSize: '13.5px' }}
                        required
                      />

                      <div>
                        <span style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                          AI-Extracted Reference Answer
                        </span>
                        <textarea
                          rows="2"
                          value={q.referenceAnswer}
                          onChange={(e) => updatePreviewQuestion(idx, { referenceAnswer: e.target.value })}
                          style={{ width: '100%', fontSize: '12.5px' }}
                          required
                        />
                      </div>

                      <div className="ai-concept-pills">
                        {(q.concepts || []).map((c, cIdx) => (
                          <span
                            key={`${c.concept}-${cIdx}`}
                            className={`ai-concept-pill ${c.required ? 'required' : ''}`}
                            title={`Weight: ${c.weight}${c.required ? ' (Required)' : ''}`}
                          >
                            {c.concept} ({c.weight})
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  <button type="submit" className="lux-btn" disabled={pdfBusy}>
                    <SparklesIcon size={16} />
                    <span>{pdfBusy && pdfAction === 'confirm' ? 'Creating Full Exam…' : 'Confirm & Create Full Exam →'}</span>
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={pdfBusy}
                    onClick={() => setPreview(null)}
                  >
                    Discard Preview
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      <div className="surface form-surface">
        <div className="exam-list-header">
          <div>
            <span className="eyebrow">CREATED EXAMS</span>
            <h2 style={{ margin: 0, font: '800 22px Manrope, sans-serif', color: 'var(--text)' }}>
              Manage Created Exams ({exams.length})
            </h2>
          </div>

          <div className="exam-search-wrap">
            <span className="exam-search-icon">
              <SearchIcon size={16} />
            </span>
            <input
              type="text"
              placeholder="Search by title or subject..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {notice && <div className="success-banner">{notice}</div>}

        {loadingExams ? (
          <LoadingState label="Loading created exams..." />
        ) : examsErr ? (
          <ErrorState title="Could not load exams" message={examsErr} onRetry={loadExams} />
        ) : filteredExams.length === 0 ? (
          <EmptyState
            title={exams.length === 0 ? 'No exams created yet' : 'No matching exams'}
            message={
              exams.length === 0
                ? 'Create your first assessment above manually or from a question paper PDF.'
                : 'Try a different search term.'
            }
          />
        ) : (
          <div className="exam-list">
            {filteredExams.map((exam) => {
              const isEditing = editingId === exam.id
              return (
                <div key={exam.id} className="exam-item">
                  <div className="exam-item-row">
                    <div className="exam-item-info">
                      <Link to={`/exams/${exam.id}`} className="exam-item-title">
                        {exam.title}
                      </Link>
                      <div className="exam-item-meta">
                        <span className="tag">{exam.subject}</span>
                        <span>Date: {formatDate(exam.examDate)}</span>
                        {exam.teacherName && <span>Owner: {exam.teacherName}</span>}
                      </div>
                    </div>

                    <div className="exam-item-actions">
                      <button
                        type="button"
                        className="ghost-btn"
                        style={{ padding: '8px 14px', fontSize: '12.5px' }}
                        onClick={() => (isEditing ? cancelEdit() : startEdit(exam))}
                      >
                        <EditIcon size={14} />
                        <span>{isEditing ? 'Close Edit' : 'Edit'}</span>
                      </button>

                      <Link
                        to={`/exams/${exam.id}`}
                        className="btn-netflix-ghost"
                        style={{ padding: '8px 14px', fontSize: '12.5px' }}
                      >
                        <span>Questions &amp; Rubrics →</span>
                      </Link>
                    </div>
                  </div>

                  {isEditing && (
                    <form onSubmit={(e) => saveEdit(e, exam.id)} className="exam-inline-edit">
                      {editErr && <div className="error-banner">{editErr}</div>}

                      <div className="exam-form-grid">
                        <label className="full-span">
                          Exam title
                          <input
                            value={editForm.title}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, title: e.target.value }))}
                            required
                          />
                        </label>

                        <label>
                          Subject
                          <input
                            value={editForm.subject}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, subject: e.target.value }))}
                            required
                          />
                        </label>

                        <label>
                          Exam date
                          <input
                            type="date"
                            value={editForm.examDate}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, examDate: e.target.value }))}
                          />
                        </label>

                        <div className="exam-form-actions">
                          <button type="submit" className="lux-btn" disabled={editBusy}>
                            {editBusy ? 'Saving…' : 'Save Changes'}
                          </button>
                          <button type="button" className="ghost-btn" onClick={cancelEdit} disabled={editBusy}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
