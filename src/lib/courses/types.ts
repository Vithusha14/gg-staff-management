export type StudyLevel = "Diploma" | "Undergraduate" | "Postgraduate" | "Other";

export type Programme = {
  id: string;
  university: string;
  country: string;
  city: string;
  program: string;
  study_level: StudyLevel;
  duration: string;
  intake: string;
  tuition_amount: number | null;
  currency: string;
  ielts: string;
  entry_requirements: string;
  scholarship: string;
  ranking: string;
  website: string;
  /** University homepage when the programme row has its own page URL. */
  university_website?: string;
  field: string;
  application_route: string;
  staff_notes: string;
  /** Official logo stored on universities.logo_url. Null shows initials. */
  logo_url?: string | null;
  /** Campus photo stored on universities.cover_url. Null leaves the photo area plain. */
  cover_url?: string | null;
};

export type ProgrammeQuotationItem = {
  programme_id: string;
  university: string;
  city: string;
  country: string;
  program: string;
  study_level: string;
  duration: string;
  tuition_label: string;
  intake: string;
  ielts: string;
  entry_requirements: string;
};

export type SavedQuotation = {
  id: string;
  student_name: string;
  message: string | null;
  prepared_by: string;
  created_at: string;
  items: ProgrammeQuotationItem[];
};
