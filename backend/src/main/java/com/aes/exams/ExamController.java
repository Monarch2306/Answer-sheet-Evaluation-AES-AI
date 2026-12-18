package com.aes.exams;

import com.aes.aiclient.dto.ParsedExamDto;
import com.aes.auth.UserPrincipal;
import com.aes.common.ApiResponse;
import com.aes.exams.dto.ExamCreateRequest;
import com.aes.exams.dto.ExamFromPdfResponse;
import com.aes.exams.dto.ExamPdfImportRequest;
import com.aes.exams.dto.ExamResponse;
import com.aes.exams.dto.ExamUpdateRequest;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/exams")
public class ExamController {

    private final ExamService examService;
    private final ExamPdfImportService examPdfImportService;

    public ExamController(ExamService examService, ExamPdfImportService examPdfImportService) {
        this.examService = examService;
        this.examPdfImportService = examPdfImportService;
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<ExamResponse> create(@Valid @RequestBody ExamCreateRequest request,
                                             @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(examService.create(request, principal), "Exam created");
    }

    @PostMapping(value = "/analyze-pdf", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public ApiResponse<ParsedExamDto> analyzePdf(@RequestPart("file") MultipartFile file) {
        return ApiResponse.ok(examPdfImportService.analyzePdf(file), "Question paper analyzed");
    }

    @PostMapping(value = "/from-pdf", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<ExamFromPdfResponse> createFromPdf(
            @RequestPart("file") MultipartFile file,
            @RequestParam(required = false) String title,
            @RequestParam(required = false) String subject,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate examDate,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(
                examPdfImportService.createFromPdf(file, title, subject, examDate, principal),
                "Full exam generated from PDF"
        );
    }

    @PostMapping("/import")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<ExamFromPdfResponse> createFromAnalyzed(
            @Valid @RequestBody ExamPdfImportRequest request,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(
                examPdfImportService.createFromAnalyzed(request, principal),
                "Full exam created from analyzed questions"
        );
    }

    @PostMapping(value = "/{id}/import-pdf", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public ApiResponse<ExamFromPdfResponse> importQuestionsPdf(
            @PathVariable Long id,
            @RequestPart("file") MultipartFile file,
            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(
                examPdfImportService.importQuestionsIntoExam(id, file, principal),
                "Questions imported from PDF"
        );
    }

    @GetMapping
    public ApiResponse<List<ExamResponse>> list(@AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(examService.listAll(principal));
    }

    @GetMapping("/{id}")
    public ApiResponse<ExamResponse> get(@PathVariable Long id,
                                         @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(examService.getById(id, principal));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public ApiResponse<ExamResponse> update(@PathVariable Long id,
                                            @Valid @RequestBody ExamUpdateRequest request,
                                            @AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(examService.update(id, request, principal), "Exam updated");
    }
}
