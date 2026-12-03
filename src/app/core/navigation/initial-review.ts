import { RegistroDraft } from '../../features/registro/domain/models/registro.model';
import { personalChecks, personalSteps } from '../../features/registro/domain/models/registro-validation';
export interface InitialReviewSection { title: string; complete: boolean; missing: string[]; }
export function reviewInitialRegistration(draft: RegistroDraft): InitialReviewSection[] {
  const titles=['Identificación básica','Origen y residencia','Contacto','Fotografía y biométricos'];
  return personalSteps.map((step,i)=>{const missing=personalChecks(draft,step).issues.map(issue=>issue.label);return {title:titles[i],complete:!missing.length,missing};});
}
