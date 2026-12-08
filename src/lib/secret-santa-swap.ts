import { randomInt } from "crypto"
import type { PrismaClient } from "@prisma/client"

/**
 * Échange ponctuel d'une attribution Secret Santa, sans révéler les paires.
 *
 * Le « demandeur » a tiré une personne à éviter (ex. son ou sa partenaire). On
 * échange son destinataire avec celui d'un participant B tiré au hasard parmi
 * ceux qui :
 *   - n'ont pas encore ouvert leur cadeau (revealedAt = null) ;
 *   - ne sont ni le demandeur, ni la personne à éviter ;
 *   - ne sont pas le Secret Santa du demandeur (sinon il se tirerait lui-même).
 *
 * Après l'échange : demandeur → ancien destinataire de B, B → personne à éviter.
 * Le cadeau du demandeur est refermé (revealedAt = null). Les résultats ne
 * contiennent que des compteurs, jamais de nom.
 *
 * Utilisé par `scripts/secret-santa-swap.ts` et par la route admin temporaire.
 */

export class SecretSantaSwapError extends Error {}

export type SecretSantaSwapResult = {
  applied: boolean
  total: number
  eligibleCount: number
}

export async function swapSecretSantaAssignment(
  prisma: PrismaClient,
  params: { editionId: string; requesterId: string; avoidId: string; apply: boolean },
): Promise<SecretSantaSwapResult> {
  const { editionId, requesterId, avoidId, apply } = params
  if (requesterId === avoidId) throw new SecretSantaSwapError("Les deux comptes désignent la même personne")

  const assignments = await prisma.secretSantaAssignment.findMany({
    where: { editionId },
    select: { id: true, giverId: true, receiverId: true, revealedAt: true },
  })
  if (assignments.length === 0) throw new SecretSantaSwapError("Aucun tirage pour l'édition active")

  const mine = assignments.find((a) => a.giverId === requesterId)
  if (!mine) throw new SecretSantaSwapError("Tu n'as pas d'attribution dans ce tirage")
  if (mine.receiverId !== avoidId) {
    throw new SecretSantaSwapError("Tu n'as pas tiré cette personne : rien à échanger")
  }

  const mySanta = assignments.find((a) => a.receiverId === requesterId)
  const excluded = new Set([requesterId, avoidId, mySanta?.giverId])
  const candidates = assignments.filter((a) => a.revealedAt === null && !excluded.has(a.giverId))

  const result = { total: assignments.length, eligibleCount: candidates.length }
  if (candidates.length === 0) throw new SecretSantaSwapError("Aucun participant éligible pour l'échange")
  if (!apply) return { applied: false, ...result }

  const other = candidates[randomInt(candidates.length)]
  const newReceiverId = other.receiverId

  // Garde-fous (redondants avec le filtre, mais on ne touche pas à la prod sans).
  if (newReceiverId === requesterId) throw new SecretSantaSwapError("Échange refusé : tu te tirerais toi-même")
  if (newReceiverId === avoidId) throw new SecretSantaSwapError("Échange refusé : la personne à éviter resterait tirée")
  if (other.giverId === avoidId) throw new SecretSantaSwapError("Échange refusé : la personne à éviter se tirerait elle-même")

  await prisma.$transaction(async (tx) => {
    // Ordre imposé par @@unique([editionId, receiverId]) : on libère d'abord
    // la personne à éviter, on la donne à B, puis on recrée la ligne du demandeur.
    await tx.secretSantaAssignment.delete({ where: { id: mine.id } })
    await tx.secretSantaAssignment.update({
      where: { id: other.id },
      data: { receiverId: avoidId },
    })
    await tx.secretSantaAssignment.create({
      data: { editionId, giverId: requesterId, receiverId: newReceiverId, revealedAt: null },
    })

    // Vérification finale avant commit : même nombre de lignes, personne ne
    // s'offre à soi-même, le demandeur n'a plus la personne à éviter.
    const after = await tx.secretSantaAssignment.findMany({
      where: { editionId },
      select: { giverId: true, receiverId: true },
    })
    if (after.length !== assignments.length) throw new SecretSantaSwapError("Nombre d'attributions modifié, annulation")
    if (after.some((a) => a.giverId === a.receiverId)) throw new SecretSantaSwapError("Auto-attribution détectée, annulation")
    if (after.some((a) => a.giverId === requesterId && a.receiverId === avoidId)) {
      throw new SecretSantaSwapError("Tu as toujours la personne à éviter, annulation")
    }
  })

  return { applied: true, ...result }
}
