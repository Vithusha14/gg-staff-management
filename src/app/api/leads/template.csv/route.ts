export async function GET() {
  return new Response(
    "student_name,student_email,student_phone,course_interest,destination_country,source,status,notes\r\n",
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="lead-import-template.csv"',
        "Cache-Control": "public, max-age=3600",
      },
    },
  );
}
