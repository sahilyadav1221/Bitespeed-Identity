import { Contact, LinkPrecedence } from "@prisma/client";
import { prisma } from "../lib/prisma";

interface IdentifyInput {
  email?: string | null;
  phoneNumber?: string | null;
}

interface ConsolidatedContact {
  primaryContatctId: number;
  emails: string[];
  phoneNumbers: string[];
  secondaryContactIds: number[];
}

/**
 * Given a set of contacts (which may include secondaries), resolve every
 * contact to its root primary and return the full cluster for each primary.
 */
async function fetchAllClusters(contacts: Contact[]): Promise<Contact[]> {
  // Collect all primary IDs referenced by the matched contacts
  const primaryIds = new Set<number>();

  for (const c of contacts) {
    if (c.linkPrecedence === LinkPrecedence.primary) {
      primaryIds.add(c.id);
    } else if (c.linkedId !== null) {
      primaryIds.add(c.linkedId);
    }
  }

  if (primaryIds.size === 0) return [];

  // Fetch all contacts that belong to any of these clusters
  return prisma.contact.findMany({
    where: {
      deletedAt: null,
      OR: [
        { id: { in: Array.from(primaryIds) } },
        { linkedId: { in: Array.from(primaryIds) } },
      ],
    },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Merge multiple clusters into one: the oldest primary wins.
 * All other primaries become secondaries pointing to the oldest primary.
 * Their existing secondaries are re-linked to the oldest primary too.
 */
async function mergeClusters(
  allContacts: Contact[]
): Promise<Contact[]> {
  const primaries = allContacts
    .filter((c) => c.linkPrecedence === LinkPrecedence.primary)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  if (primaries.length <= 1) return allContacts;

  const [winner, ...losers] = primaries;
  const loserIds = losers.map((l) => l.id);

  // Demote losing primaries and re-link all their secondaries to the winner
  await prisma.contact.updateMany({
    where: {
      OR: [
        { id: { in: loserIds } },
        { linkedId: { in: loserIds } },
      ],
      deletedAt: null,
    },
    data: {
      linkedId: winner.id,
      linkPrecedence: LinkPrecedence.secondary,
      updatedAt: new Date(),
    },
  });

  // Re-fetch the fully merged cluster
  return prisma.contact.findMany({
    where: {
      deletedAt: null,
      OR: [{ id: winner.id }, { linkedId: winner.id }],
    },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Build the API response shape from a flat list of contacts in one cluster.
 * The first item must be the primary (ensured by orderBy createdAt asc).
 */
function buildResponse(contacts: Contact[]): ConsolidatedContact {
  const primary = contacts.find(
    (c) => c.linkPrecedence === LinkPrecedence.primary
  )!;
  const secondaries = contacts.filter(
    (c) => c.linkPrecedence === LinkPrecedence.secondary
  );

  const emails: string[] = [];
  const phoneNumbers: string[] = [];

  // Primary values come first
  if (primary.email) emails.push(primary.email);
  if (primary.phoneNumber) phoneNumbers.push(primary.phoneNumber);

  for (const s of secondaries) {
    if (s.email && !emails.includes(s.email)) emails.push(s.email);
    if (s.phoneNumber && !phoneNumbers.includes(s.phoneNumber))
      phoneNumbers.push(s.phoneNumber);
  }

  return {
    primaryContatctId: primary.id,
    emails,
    phoneNumbers,
    secondaryContactIds: secondaries.map((s) => s.id),
  };
}

export async function identify(
  input: IdentifyInput
): Promise<ConsolidatedContact> {
  const { email, phoneNumber } = input;

  // Build the OR conditions dynamically — only include non-null values
  const orConditions: object[] = [];
  if (email) orConditions.push({ email });
  if (phoneNumber) orConditions.push({ phoneNumber });

  // Step 1: Find all directly matching contacts
  const matchedContacts = await prisma.contact.findMany({
    where: {
      deletedAt: null,
      OR: orConditions,
    },
    orderBy: { createdAt: "asc" },
  });

  // Step 2: No matches → brand-new primary contact
  if (matchedContacts.length === 0) {
    const newContact = await prisma.contact.create({
      data: {
        email: email ?? null,
        phoneNumber: phoneNumber ?? null,
        linkPrecedence: LinkPrecedence.primary,
        linkedId: null,
      },
    });
    return buildResponse([newContact]);
  }

  // Step 3: Expand to full clusters for all matched contacts
  let clusterContacts = await fetchAllClusters(matchedContacts);

  // Step 4: If there are multiple primaries, merge clusters
  const primaries = clusterContacts.filter(
    (c) => c.linkPrecedence === LinkPrecedence.primary
  );
  if (primaries.length > 1) {
    clusterContacts = await mergeClusters(clusterContacts);
  }

  // Step 5: Determine if the incoming request contains new information
  const existingEmails = new Set(
    clusterContacts.map((c) => c.email).filter(Boolean)
  );
  const existingPhones = new Set(
    clusterContacts.map((c) => c.phoneNumber).filter(Boolean)
  );

  const hasNewEmail = email && !existingEmails.has(email);
  const hasNewPhone = phoneNumber && !existingPhones.has(phoneNumber);

  if (hasNewEmail || hasNewPhone) {
    // New info arrives → create a secondary contact under the primary
    const primary = clusterContacts.find(
      (c) => c.linkPrecedence === LinkPrecedence.primary
    )!;

    const newSecondary = await prisma.contact.create({
      data: {
        email: email ?? null,
        phoneNumber: phoneNumber ?? null,
        linkedId: primary.id,
        linkPrecedence: LinkPrecedence.secondary,
      },
    });

    clusterContacts.push(newSecondary);
  }

  return buildResponse(clusterContacts);
}
