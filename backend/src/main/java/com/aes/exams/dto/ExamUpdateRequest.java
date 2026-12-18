package com.aes.exams.dto;

import jakarta.validation.constraints.NotBlank;

import java.time.LocalDate;

public record ExamUpdateRequest(
        @NotBlank(message = "Title is required") String title,
        @NotBlank(message = "Subject is required") String subject,
        LocalDate examDate
) {}
