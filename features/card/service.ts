// Card templates: the designs payment pages hand out as entry cards.
import { prisma } from "@/lib/prisma";
import type { CardTemplate, Prisma } from "@/lib/generated/prisma";
import { ApiError } from "@/lib/server/http/errors";
import { sanitizeCardFields } from "@/lib/shared/card";
import type { CardTemplateDto } from "@/types/api";
import type { SaveCardTemplateInput } from "./schema";

export function toCardTemplateDto(t: CardTemplate, usedBy = 0): CardTemplateDto {
  return {
    id: t.id,
    name: t.name,
    background: t.background ?? null,
    width: t.width,
    height: t.height,
    fields: sanitizeCardFields(t.fields),
    usedBy,
    updatedAt: t.updatedAt.toISOString(),
  };
}

export async function listCardTemplates(): Promise<CardTemplateDto[]> {
  const rows = await prisma.cardTemplate.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { pages: true } } } });
  return rows.map(r => toCardTemplateDto(r, r._count.pages));
}

export async function getCardTemplate(id: number): Promise<CardTemplateDto> {
  const row = await prisma.cardTemplate.findUnique({ where: { id }, include: { _count: { select: { pages: true } } } });
  if (!row) throw ApiError.notFound("Card template not found");
  return toCardTemplateDto(row, row._count.pages);
}

const data = (input: SaveCardTemplateInput) => ({
  name: input.name,
  background: input.background ?? null,
  width: input.width,
  height: input.height,
  fields: input.fields as unknown as Prisma.InputJsonValue,
});

export async function createCardTemplate(input: SaveCardTemplateInput): Promise<CardTemplateDto> {
  return toCardTemplateDto(await prisma.cardTemplate.create({ data: data(input) }));
}

/** Cards are drawn from the template each time, so a change shows on cards already handed out. */
export async function updateCardTemplate(id: number, input: SaveCardTemplateInput): Promise<CardTemplateDto> {
  if (!(await prisma.cardTemplate.findUnique({ where: { id }, select: { id: true } }))) throw ApiError.notFound("Card template not found");
  await prisma.cardTemplate.update({ where: { id }, data: data(input) });
  return getCardTemplate(id);
}

/** A template in use can't be deleted: people who paid would lose their card. */
export async function deleteCardTemplate(id: number): Promise<void> {
  const used = await prisma.paymentPage.count({ where: { cardTemplateId: id } });
  if (used > 0) throw ApiError.conflict(`${used} payment page${used === 1 ? " uses" : "s use"} this template. Choose another card on ${used === 1 ? "that page" : "those pages"} first.`);
  await prisma.cardTemplate.delete({ where: { id } });
}
