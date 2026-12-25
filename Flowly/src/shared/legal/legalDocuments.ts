import rawLegalData from './legalDocumentsData.json';

export type LegalDocumentType = 'privacy' | 'terms';

export interface LegalSummaryBullet {
  label: string;
  text: string;
}

export interface LegalBulletItem {
  label?: string;
  text: string;
}

export interface LegalTableRow {
  leftTitle?: string;
  leftParagraphs?: string[];
  leftBullets?: string[];
  rightParagraphs?: string[];
  rightChecks?: string[];
  rightBullets?: string[];
}

export type LegalSectionBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'subheading'; text: string }
  | { type: 'bullets'; items: LegalBulletItem[] }
  | { type: 'table'; headers: [string, string]; rows: LegalTableRow[] };

export interface LegalSection {
  heading: string;
  pageBreakBefore?: boolean;
  blocks: LegalSectionBlock[];
}

export interface LegalDocument {
  type: LegalDocumentType;
  title: string;
  fileName: string;
  fallbackFileName: string;
  assetFileName: string;
  effectiveDate: string;
  updatedAt: string;
  summaryHeading: string;
  summaryBullets: LegalSummaryBullet[];
  sections: LegalSection[];
}

export interface LegalDocumentPage {
  index: number;
  includeHeader: boolean;
  sections: LegalSection[];
}

export const SUPPORT_EMAIL: string = rawLegalData.supportEmail;
export const LEGAL_UPDATED_AT: string = rawLegalData.updatedAt;

export const LEGAL_DOCUMENTS: Record<LegalDocumentType, LegalDocument> =
  rawLegalData.documents as Record<LegalDocumentType, LegalDocument>;

export function splitDocumentIntoPages(doc: LegalDocument): LegalDocumentPage[] {
  const pages: LegalDocumentPage[] = [];
  let currentSections: LegalSection[] = [];

  for (const section of doc.sections) {
    if (section.pageBreakBefore && currentSections.length > 0) {
      pages.push({
        index: pages.length,
        includeHeader: pages.length === 0,
        sections: currentSections,
      });
      currentSections = [];
    }
    currentSections.push(section);
  }

  if (currentSections.length > 0 || pages.length === 0) {
    pages.push({
      index: pages.length,
      includeHeader: pages.length === 0,
      sections: currentSections,
    });
  }

  return pages;
}

export function resolveLegalDocument(rawDoc?: string | string[]): LegalDocument {
  const value = Array.isArray(rawDoc) ? rawDoc[0] : rawDoc;
  if (value === 'terms') return LEGAL_DOCUMENTS.terms;
  return LEGAL_DOCUMENTS.privacy;
}

export function getAppVersionLabel(
  version?: string | null,
  buildNumber?: string | null,
): string {
  const resolvedVersion =
    typeof version === 'string' && version.trim().length > 0
      ? version.trim()
      : '1.0.0';
  const resolvedBuild =
    typeof buildNumber === 'string' && buildNumber.trim().length > 0
      ? buildNumber.trim()
      : '';
  if (resolvedBuild && resolvedBuild !== resolvedVersion) {
    return `Версия ${resolvedVersion} (${resolvedBuild})`;
  }
  return `Версия ${resolvedVersion}`;
}
