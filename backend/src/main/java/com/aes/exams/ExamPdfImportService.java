package com.aes.exams;

import com.aes.aiclient.AiServiceClient;
import com.aes.aiclient.dto.ParsedExamConceptDto;
import com.aes.aiclient.dto.ParsedExamDto;
import com.aes.aiclient.dto.ParsedExamQuestionDto;
import com.aes.audit.AuditService;
import com.aes.auth.UserPrincipal;
import com.aes.common.BadRequestException;
import com.aes.common.ResourceAuthorizationService;
import com.aes.exams.dto.ExamFromPdfResponse;
import com.aes.exams.dto.ExamPdfImportRequest;
import com.aes.exams.dto.ExamResponse;
import com.aes.questions.Question;
import com.aes.questions.QuestionRepository;
import com.aes.rubrics.Rubric;
import com.aes.rubrics.RubricConcept;
import com.aes.rubrics.RubricRepository;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Service
@SuppressWarnings("null")
public class ExamPdfImportService {

    private final AiServiceClient aiServiceClient;
    private final ExamRepository examRepository;
    private final ExamService examService;
    private final QuestionRepository questionRepository;
    private final RubricRepository rubricRepository;
    private final ResourceAuthorizationService authorizationService;
    private final AuditService auditService;

    public ExamPdfImportService(
            AiServiceClient aiServiceClient,
            ExamRepository examRepository,
            ExamService examService,
            QuestionRepository questionRepository,
            RubricRepository rubricRepository,
            ResourceAuthorizationService authorizationService,
            AuditService auditService
    ) {
        this.aiServiceClient = aiServiceClient;
        this.examRepository = examRepository;
        this.examService = examService;
        this.questionRepository = questionRepository;
        this.rubricRepository = rubricRepository;
        this.authorizationService = authorizationService;
        this.auditService = auditService;
    }

    public ParsedExamDto analyzePdf(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Please upload a non-empty PDF file.");
        }
        String originalName = file.getOriginalFilename();
        String contentType = file.getContentType();
        boolean isPdfByName = originalName != null && originalName.toLowerCase().endsWith(".pdf");
        boolean isPdfByType = "application/pdf".equalsIgnoreCase(contentType);
        if (!isPdfByName && !isPdfByType) {
            throw new BadRequestException("Only PDF files (.pdf) are supported for AI exam generation.");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new BadRequestException("Could not read uploaded PDF file.");
        }
        if (bytes.length == 0) {
            throw new BadRequestException("Uploaded PDF file is empty.");
        }

        final String safeName = (originalName != null && !originalName.isBlank())
                ? originalName
                : "question-paper.pdf";
        ByteArrayResource resource = new ByteArrayResource(bytes) {
            @Override
            public String getFilename() {
                return safeName;
            }
        };

        ParsedExamDto parsed = aiServiceClient.parseExamPdf(resource, safeName);
        if (parsed == null || parsed.questions() == null || parsed.questions().isEmpty()) {
            throw new BadRequestException("AI could not extract any questions from the uploaded PDF.");
        }
        return parsed;
    }

    @Transactional
    public ExamFromPdfResponse createFromPdf(
            MultipartFile file,
            String titleOverride,
            String subjectOverride,
            LocalDate examDateOverride,
            UserPrincipal teacher
    ) {
        ParsedExamDto parsed = analyzePdf(file);
        String resolvedTitle = firstNonBlank(titleOverride, parsed.title(), "AI Generated Exam");
        String resolvedSubject = firstNonBlank(subjectOverride, parsed.subject(), "General");
        LocalDate resolvedDate = examDateOverride != null ? examDateOverride : parseDateOrNull(parsed.examDate());

        ExamPdfImportRequest request = new ExamPdfImportRequest(
                resolvedTitle,
                resolvedSubject,
                resolvedDate,
                parsed.sourceType(),
                parsed.warnings(),
                parsed.questions()
        );
        return createFromAnalyzed(request, teacher);
    }

    @Transactional
    public ExamFromPdfResponse createFromAnalyzed(ExamPdfImportRequest request, UserPrincipal teacher) {
        Exam exam = new Exam();
        exam.setTitle(request.title().trim());
        exam.setSubject(request.subject().trim());
        exam.setExamDate(request.examDate());
        exam.setTeacher(teacher.getUser());
        exam = examRepository.save(exam);

        int[] counts = persistQuestionsAndRubrics(exam, request.questions(), new HashSet<>());
        if (auditService != null) {
            auditService.log(
                    teacher.getId(),
                    "EXAM_CREATED_FROM_PDF",
                    "Exam",
                    exam.getId(),
                    "questions=" + counts[0] + ", rubrics=" + counts[1]
            );
        }

        ExamResponse examResponse = new ExamResponse(
                exam.getId(),
                exam.getTitle(),
                exam.getSubject(),
                exam.getExamDate(),
                exam.getTeacher().getId(),
                exam.getTeacher().getName(),
                exam.getCreatedAt()
        );
        List<String> warnings = request.warnings() != null ? request.warnings() : List.of();
        return new ExamFromPdfResponse(examResponse, counts[0], counts[1], request.sourceType(), warnings);
    }

    @Transactional
    public ExamFromPdfResponse importQuestionsIntoExam(Long examId, MultipartFile file, UserPrincipal principal) {
        Exam exam = examService.findOrThrow(examId);
        authorizationService.requireExamWrite(exam, principal);

        ParsedExamDto parsed = analyzePdf(file);
        Set<Integer> usedNumbers = new HashSet<>();
        for (Question existing : questionRepository.findByExamIdOrderByQuestionNumberAsc(examId)) {
            usedNumbers.add(existing.getQuestionNumber());
        }

        int[] counts = persistQuestionsAndRubrics(exam, parsed.questions(), usedNumbers);
        if (auditService != null) {
            auditService.log(
                    principal.getId(),
                    "EXAM_QUESTIONS_IMPORTED_FROM_PDF",
                    "Exam",
                    exam.getId(),
                    "questions=" + counts[0] + ", rubrics=" + counts[1]
            );
        }

        ExamResponse examResponse = new ExamResponse(
                exam.getId(),
                exam.getTitle(),
                exam.getSubject(),
                exam.getExamDate(),
                exam.getTeacher().getId(),
                exam.getTeacher().getName(),
                exam.getCreatedAt()
        );
        List<String> warnings = parsed.warnings() != null ? parsed.warnings() : List.of();
        return new ExamFromPdfResponse(examResponse, counts[0], counts[1], parsed.sourceType(), warnings);
    }

    private int[] persistQuestionsAndRubrics(
            Exam exam,
            List<ParsedExamQuestionDto> incoming,
            Set<Integer> usedNumbers
    ) {
        int nextNumber = usedNumbers.stream().mapToInt(Integer::intValue).max().orElse(0) + 1;
        int questionsCreated = 0;
        int rubricsCreated = 0;

        for (ParsedExamQuestionDto qDto : incoming) {
            int qNum = (qDto.questionNumber() != null && qDto.questionNumber() > 0 && !usedNumbers.contains(qDto.questionNumber()))
                    ? qDto.questionNumber()
                    : nextNumber++;
            usedNumbers.add(qNum);
            nextNumber = Math.max(nextNumber, qNum + 1);

            Question question = new Question();
            question.setExam(exam);
            question.setQuestionNumber(qNum);
            question.setText(qDto.text().trim());
            question.setMaxMarks(qDto.maxMarks() != null && qDto.maxMarks() > 0 ? qDto.maxMarks() : 10.0);
            question = questionRepository.save(question);
            questionsCreated++;

            Rubric rubric = new Rubric();
            rubric.setQuestion(question);
            rubric.setReferenceAnswer(qDto.referenceAnswer().trim());
            List<ParsedExamConceptDto> concepts = qDto.concepts() != null ? qDto.concepts() : List.of();
            int conceptCount = 0;
            for (ParsedExamConceptDto cDto : concepts) {
                if (cDto.concept() == null || cDto.concept().isBlank()) continue;
                RubricConcept concept = new RubricConcept();
                concept.setRubric(rubric);
                concept.setConcept(cDto.concept().trim());
                concept.setWeight(cDto.weight() != null && cDto.weight() > 0 ? cDto.weight() : 1.0);
                concept.setRequired(Boolean.TRUE.equals(cDto.required()));
                concept.setNegative(Boolean.TRUE.equals(cDto.negative()));
                rubric.getConcepts().add(concept);
                conceptCount++;
            }
            if (conceptCount == 0) {
                RubricConcept fallback = new RubricConcept();
                fallback.setRubric(rubric);
                fallback.setConcept("core concept");
                fallback.setWeight(1.0);
                fallback.setRequired(true);
                fallback.setNegative(false);
                rubric.getConcepts().add(fallback);
                conceptCount = 1;
            }
            int minReq = qDto.minRequiredConcepts() != null ? qDto.minRequiredConcepts() : 1;
            rubric.setMinRequiredConcepts(Math.max(0, Math.min(minReq, conceptCount)));
            rubricRepository.save(rubric);
            rubricsCreated++;
        }

        return new int[]{questionsCreated, rubricsCreated};
    }

    private static String firstNonBlank(String... candidates) {
        for (String c : candidates) {
            if (c != null && !c.isBlank()) {
                return c.trim();
            }
        }
        return "";
    }

    private static LocalDate parseDateOrNull(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return LocalDate.parse(raw.trim());
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }
}
