import type { StaffDirectoryPerson, TaskCardPayload } from "@/lib/tasks/card-data";

export function enrichTaskCard(card: TaskCardPayload, directory: StaffDirectoryPerson[]): TaskCardPayload {
  const people = new Map(directory.map((person) => [person.id, person]));
  return {
    ...card,
    directory: directory.length ? directory : card.directory,
    members: card.members.map((member) => {
      const person = people.get(member.id);
      return person ? { ...member, fullName: person.fullName, username: person.username } : member;
    }),
    comments: card.comments.map((comment) => {
      const person = people.get(comment.authorId);
      return person
        ? { ...comment, authorName: person.fullName, authorUsername: person.username }
        : comment;
    }),
  };
}
