package dev.justashelf.model;

public record FieldDefinition(
    String key,
    String label,
    String type,
    boolean required,
    String placeholder
) {}
