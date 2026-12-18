package com.aes.aiclient.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;

public record ParsedExamConceptDto(
        @NotBlank(message = "Concept is required") String concept,
        @Positive(message = "Weight must be positive") Double weight,
        Boolean required,
        Boolean negative
) {}
