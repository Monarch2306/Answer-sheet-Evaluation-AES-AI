package com.aes.aiclient.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

import java.util.List;

public record ParsedExamQuestionDto(
        @NotNull @Positive(message = "questionNumber must be positive") Integer questionNumber,
        @NotBlank(message = "Question text is required") String text,
        @NotNull @Positive(message = "maxMarks must be positive") Double maxMarks,
        @NotBlank(message = "referenceAnswer is required") String referenceAnswer,
        Integer minRequiredConcepts,
        @NotEmpty(message = "At least one concept is required") @Valid List<ParsedExamConceptDto> concepts
) {}
