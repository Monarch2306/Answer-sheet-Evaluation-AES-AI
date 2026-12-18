package com.aes.aiclient.dto;

import java.util.List;

public record ParsedExamDto(
        String title,
        String subject,
        String examDate,
        Double totalMarks,
        String sourceType,
        List<ParsedExamQuestionDto> questions,
        List<String> warnings
) {}
