package com.aes.exams;

import com.aes.aiclient.AiServiceClient;
import com.aes.aiclient.dto.ParsedExamConceptDto;
import com.aes.aiclient.dto.ParsedExamDto;
import com.aes.aiclient.dto.ParsedExamQuestionDto;
import com.aes.audit.AuditService;
import com.aes.auth.UserPrincipal;
import com.aes.common.BadRequestException;
import com.aes.common.ResourceAuthorizationService;
import com.aes.common.Role;
import com.aes.questions.Question;
import com.aes.questions.QuestionRepository;
import com.aes.rubrics.Rubric;
import com.aes.rubrics.RubricRepository;
import com.aes.users.User;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@SuppressWarnings("null")
class ExamPdfImportServiceTest {

    @Mock AiServiceClient aiServiceClient;
    @Mock ExamRepository examRepository;
    @Mock ExamService examService;
    @Mock QuestionRepository questionRepository;
    @Mock RubricRepository rubricRepository;
    @Mock ResourceAuthorizationService authorizationService;
    @Mock AuditService auditService;
    @InjectMocks ExamPdfImportService service;

    @Test
    void analyzePdfRejectsNonPdfFiles() {
        MockMultipartFile file = new MockMultipartFile("file", "notes.txt", "text/plain", "hello".getBytes());

        assertThrows(BadRequestException.class, () -> service.analyzePdf(file));
        verifyNoInteractions(aiServiceClient);
    }

    @Test
    void createFromPdfPersistsExamQuestionsAndRubrics() {
        User teacher = new User();
        teacher.setId(7L);
        teacher.setName("Teacher");
        teacher.setRole(Role.TEACHER);
        UserPrincipal principal = new UserPrincipal(teacher);

        MockMultipartFile pdf = new MockMultipartFile(
                "file", "fsd-paper.pdf", "application/pdf", "%PDF-1.4\nsample".getBytes());

        ParsedExamDto parsed = new ParsedExamDto(
                "Full Stack Development - Mid-Term",
                "Full Stack Development",
                null,
                20.0,
                "pdf_text",
                List.of(
                        new ParsedExamQuestionDto(
                                1, "Explain REST APIs", 10.0, "REST uses HTTP methods.", 1,
                                List.of(new ParsedExamConceptDto("REST", 1.5, true, false))
                        ),
                        new ParsedExamQuestionDto(
                                2, "Explain React hooks", 10.0, "useState and useEffect manage state and effects.", 1,
                                List.of(new ParsedExamConceptDto("useState", 1.5, true, false))
                        )
                ),
                List.of()
        );

        when(aiServiceClient.parseExamPdf(any(), eq("fsd-paper.pdf"))).thenReturn(parsed);
        when(examRepository.save(any(Exam.class))).thenAnswer(inv -> {
            Exam e = inv.getArgument(0);
            e.setId(100L);
            return e;
        });
        when(questionRepository.save(any(Question.class))).thenAnswer(inv -> {
            Question q = inv.getArgument(0);
            q.setId(200L + q.getQuestionNumber());
            return q;
        });
        when(rubricRepository.save(any(Rubric.class))).thenAnswer(inv -> inv.getArgument(0));

        var res = service.createFromPdf(pdf, null, null, LocalDate.of(2026, 12, 25), principal);

        assertEquals(100L, res.exam().id());
        assertEquals("Full Stack Development - Mid-Term", res.exam().title());
        assertEquals(LocalDate.of(2026, 12, 25), res.exam().examDate());
        assertEquals(2, res.questionsCreated());
        assertEquals(2, res.rubricsCreated());
        verify(questionRepository, times(2)).save(any(Question.class));
        verify(rubricRepository, times(2)).save(any(Rubric.class));
    }

    @Test
    void importQuestionsIntoExamAvoidsCollidingQuestionNumbers() {
        User teacher = new User();
        teacher.setId(7L);
        teacher.setName("Teacher");
        teacher.setRole(Role.TEACHER);
        UserPrincipal principal = new UserPrincipal(teacher);

        Exam exam = new Exam();
        exam.setId(10L);
        exam.setTitle("Existing");
        exam.setSubject("FSD");
        exam.setTeacher(teacher);

        Question existingQ1 = new Question();
        existingQ1.setId(1L);
        existingQ1.setExam(exam);
        existingQ1.setQuestionNumber(1);

        MockMultipartFile pdf = new MockMultipartFile(
                "file", "q.pdf", "application/pdf", "%PDF-1.4\nsample".getBytes());

        ParsedExamDto parsed = new ParsedExamDto(
                "Test", "FSD", null, 10.0, "pdf_text",
                List.of(new ParsedExamQuestionDto(
                        1, "Explain Docker", 10.0, "Docker packages containers.", 1,
                        List.of(new ParsedExamConceptDto("Docker", 1.5, true, false))
                )),
                List.of()
        );

        when(examService.findOrThrow(10L)).thenReturn(exam);
        when(questionRepository.findByExamIdOrderByQuestionNumberAsc(10L)).thenReturn(List.of(existingQ1));
        when(aiServiceClient.parseExamPdf(any(), eq("q.pdf"))).thenReturn(parsed);
        when(questionRepository.save(any(Question.class))).thenAnswer(inv -> inv.getArgument(0));
        when(rubricRepository.save(any(Rubric.class))).thenAnswer(inv -> inv.getArgument(0));

        var res = service.importQuestionsIntoExam(10L, pdf, principal);

        assertEquals(1, res.questionsCreated());
        verify(questionRepository).save(argThat(q -> q.getQuestionNumber() == 2));
    }
}
