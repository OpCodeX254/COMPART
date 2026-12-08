import { ArgumentMetadata, Injectable, PipeTransform } from "@nestjs/common";

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/**
 * MongoDB ids are stored in lower case, and some references (survey and
 * participant ids in surveyParticipations) are compared as plain strings.
 * Lower-case any id-shaped route or query parameter so "ABC…" and "abc…"
 * always mean the same record.
 */
@Injectable()
export class ObjectIdCasePipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata) {
    if (metadata.type !== "param" && metadata.type !== "query") return value;
    if (typeof value === "string" && OBJECT_ID.test(value)) return value.toLowerCase();
    return value;
  }
}
