package com.aes.exams.dto;

import java.util.List;

public record ExamFromPdfResponse(
        ExamResponse exam,
        int questionsCreated,
        int rubricsCreated,
        String sourceType,
        List<String> warnings
) {}
