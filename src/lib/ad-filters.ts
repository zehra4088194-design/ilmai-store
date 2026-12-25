import { z } from "zod";

export const classes = {
  GRADE_9:"Class 9", GRADE_10:"Class 10", GRADE_11:"Class 11", GRADE_12:"Class 12",
};
export const adFiltersSchema = z.object({
  roles:z.array(z.enum(["student","teacher","parent","principal"])).max(4),
  gender:z.enum(["both","boy","girl"]),
  grades:z.array(z.enum(["GRADE_9","GRADE_10","GRADE_11","GRADE_12"])).max(4),
  subjects:z.array(z.string().trim().min(1).max(60)).max(40),
});
export type AdFilters=z.infer<typeof adFiltersSchema>;
export function normalizeGrade(value:string) {
  const key=value.trim().toUpperCase().replace(/^(CLASS|GRADE)[ _-]*/,"").replace(/[ _-]/g,"");
  return Object.keys(classes).find(g=>g.replace(/^GRADE_/,"").replace(/_/g,"")===key) as AdFilters["grades"][number]|undefined;
}
export function adTargetingMetadata(input:{adFilters?:AdFilters; adAudience?:string; adGradeLevel?:string; adCategory?:string}) {
  if (input.adFilters) return {ad_filters:input.adFilters,ad_audience:null,ad_grade_level:null,ad_category:null};
  if (!input.adAudience && !input.adGradeLevel && !input.adCategory) return {};
  return {ad_filters:null,ad_audience:input.adAudience??null,ad_grade_level:input.adGradeLevel??null,ad_category:input.adCategory??null};
}
