package com.aes.exams.dto;

import com.aes.aiclient.dto.ParsedExamQuestionDto;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.time.LocalDate;
import java.util.List;

public record ExamPdfImportRequest(
        @NotBlank(message = "Title is required") String title,
        @NotBlank(message = "Subject is required") String subject,
        LocalDate examDate,
        String sourceType,
        List<String> warnings,
        @NotEmpty(message = "At least one question is required") @Valid List<ParsedExamQuestionDto> questions
) {}
