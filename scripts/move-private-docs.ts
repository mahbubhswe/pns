/**
 * One-off: move members' personal documents (NID, ownership proof, payment
 * receipt) from the public Blob store to the private one.
 *
 *   npx tsx --env-file=.env.local scripts/move-private-docs.ts          # dry run: lists what would move
 *   npx tsx --env-file=.env.local scripts/move-private-docs.ts --apply  # copy, update the database, delete the public copy
 *
 * Needs BLOB_PRIVATE_READ_WRITE_TOKEN (private store) and BLOB_READ_WRITE_TOKEN
 * (public store). Safe to run again: files already private are skipped. The
 * public copy is deleted only after the database points at the private one.
 */
import { prisma } from "@/lib/prisma";
import { copyToPrivateStorage, deletePublicBlob, hasPrivateStorage, isPrivateBlobUrl } from "@/lib/server/storage";

const FIELDS = { ownershipProofFile: "ownershipProof", nidFile: "nid", paymentReceipt: "receipt" } as const;
type Field = keyof typeof FIELDS;

async function main() {
  const apply = process.argv.includes("--apply");
  if (!hasPrivateStorage()) throw new Error("Set BLOB_PRIVATE_READ_WRITE_TOKEN first (Vercel → Storage → Blob store with Private access).");
  const users = await prisma.user.findMany({ select: { id: true, ownershipProofFile: true, nidFile: true, paymentReceipt: true } });
  let moved = 0;
  let failed = 0;
  for (const user of users) {
    for (const field of Object.keys(FIELDS) as Field[]) {
      const url = user[field];
      if (!url || isPrivateBlobUrl(url) || !/^https:\/\//i.test(url)) continue;
      if (!apply) {
        console.log(`would move  member ${user.id}  ${field}`);
        moved++;
        continue;
      }
      try {
        const privateUrl = await copyToPrivateStorage(url, FIELDS[field]);
        await prisma.user.update({ where: { id: user.id }, data: { [field]: privateUrl } });
        await deletePublicBlob(url);
        console.log(`moved       member ${user.id}  ${field}`);
        moved++;
      } catch (err) {
        console.error(`FAILED      member ${user.id}  ${field}: ${String(err)}`);
        failed++;
      }
    }
  }
  console.log(`${apply ? "Moved" : "Would move"} ${moved} file(s)${failed ? `, ${failed} failed` : ""}.`);
}

main()
  .catch(err => {
    console.error(String(err));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
