import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  programmeMatchesQuery,
  programmePassesFilters,
  universityMatchesQuery,
} from "../src/lib/courses/finder-match";
import {
  countryCode,
  countryFlagUrl,
  countrySearchText,
  formatTuition,
  officialHref,
  summarizeIntakes,
  universityFaviconUrl,
  universityInitials,
} from "../src/lib/courses/format";
import type { Programme } from "../src/lib/courses/types";
import {
  normalizeUniversityName,
  universityNamesMatch,
} from "../src/lib/courses/university-name";

const sampleProgrammes: Programme[] = [
  {
    id: "sim-bus",
    university: "Singapore Institute of Management (SIM)",
    country: "Singapore",
    city: "Singapore",
    program: "Business Management BSc",
    study_level: "Undergraduate",
    duration: "3 yrs",
    intake: "Apr - Oct",
    tuition_amount: 18000,
    currency: "SGD",
    ielts: "6",
    entry_requirements: "A-levels / Diploma",
    scholarship: "None recorded",
    ranking: "",
    website: "sim.edu.sg",
    university_website: "sim.edu.sg",
    field: "Business",
    application_route: "Agent",
    staff_notes: "",
  },
  {
    id: "aru-mba",
    university: "Anglia Ruskin University",
    country: "United Kingdom",
    city: "Cambridge / London",
    program: "MBA",
    study_level: "Postgraduate",
    duration: "1 yr",
    intake: "Sep - Jan",
    tuition_amount: 15000,
    currency: "GBP",
    ielts: "6.5",
    entry_requirements: "Bachelor degree",
    scholarship: "None recorded",
    ranking: "",
    website: "aru.ac.uk",
    university_website: "aru.ac.uk",
    field: "Business",
    application_route: "Agent",
    staff_notes: "",
  },
];

describe("Course Finder sample checks", () => {
  it("formats tuition and university initials", () => {
    assert.equal(formatTuition(18000, "SGD"), "SGD 18,000 / year");
    assert.equal(formatTuition(null, "GBP"), "-");
    assert.equal(universityInitials("Singapore Institute of Management (SIM)"), "SIM");
    assert.equal(universityInitials("Anglia Ruskin University"), "AR");
  });

  it("builds country flags and matches UK / SG search aliases", () => {
    assert.equal(countryCode("Singapore"), "SG");
    assert.equal(countryCode("United Kingdom"), "GB");
    assert.equal(countryFlagUrl("Singapore"), "https://flagcdn.com/24x18/sg.png");
    assert.match(countrySearchText("United Kingdom"), /\buk\b/);
    assert.equal(programmeMatchesQuery(sampleProgrammes[1], "uk"), true);
    assert.equal(programmeMatchesQuery(sampleProgrammes[0], "sg"), true);
    assert.equal(
      universityMatchesQuery(
        {
          name: sampleProgrammes[0].university,
          city: sampleProgrammes[0].city,
          country: sampleProgrammes[0].country,
        },
        "singapore",
      ),
      true,
    );
  });

  it("turns official university websites into https links", () => {
    assert.equal(officialHref("sim.edu.sg"), "https://sim.edu.sg");
    assert.equal(officialHref("https://aru.ac.uk"), "https://aru.ac.uk");
    assert.equal(officialHref(""), null);
    assert.equal(
      universityFaviconUrl("sim.edu.sg"),
      "https://www.google.com/s2/favicons?domain=sim.edu.sg&sz=128",
    );
  });

  it("matches university names with or without short codes", () => {
    assert.equal(
      universityNamesMatch(
        "Singapore Institute of Management (SIM)",
        "Singapore Institute of Management",
      ),
      true,
    );
    assert.equal(normalizeUniversityName("University College Dublin (UCD)"), "university college dublin");
    assert.equal(universityNamesMatch("Aston University", "Aston University London"), false);
  });

  it("filters sample programmes by university, country, level, and shortlist", () => {
    const simOnly = sampleProgrammes.filter((programme) =>
      programmePassesFilters(programme, {
        query: "",
        countries: [],
        universities: ["Singapore Institute of Management (SIM)"],
        levels: [],
        levelTab: "all",
        shortlistIds: new Set(),
      }),
    );
    assert.equal(simOnly.length, 1);
    assert.equal(simOnly[0]?.id, "sim-bus");

    const uk = sampleProgrammes.filter((programme) =>
      programmePassesFilters(programme, {
        query: "mba",
        countries: ["United Kingdom"],
        universities: [],
        levels: [],
        levelTab: "Postgraduate",
        shortlistIds: new Set(),
      }),
    );
    assert.equal(uk.length, 1);
    assert.equal(uk[0]?.program, "MBA");

    const shortlisted = sampleProgrammes.filter((programme) =>
      programmePassesFilters(programme, {
        query: "",
        countries: [],
        universities: [],
        levels: [],
        levelTab: "shortlist",
        shortlistIds: new Set(["aru-mba"]),
      }),
    );
    assert.deepEqual(
      shortlisted.map((programme) => programme.id),
      ["aru-mba"],
    );
  });

  it("summarises intake months for partner cards", () => {
    assert.equal(summarizeIntakes(["Apr - Oct", "Sep"]), "Apr - Sep - Oct");
    assert.equal(summarizeIntakes([]), "-");
  });
});
