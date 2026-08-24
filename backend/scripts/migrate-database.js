require('dotenv').config()
const { MongoClient } = require('mongodb')

const sourceUri = process.env.SOURCE_MONGODB_URI || process.env.MONGODB_URI
const targetUri = process.env.TARGET_MONGODB_URI
const allowedCollections = ['users', 'settings', 'projects', 'leads', 'metaconnections', 'metapageownerships', 'metaleaddeliveries', 'metareconciliationjobs']

async function migrate() {
  if (process.env.MIGRATE_DATA !== 'true') throw new Error('Set MIGRATE_DATA=true to confirm the non-destructive database copy')
  if (!sourceUri || !targetUri) throw new Error('SOURCE_MONGODB_URI (or MONGODB_URI) and TARGET_MONGODB_URI are required')
  if (sourceUri === targetUri) throw new Error('Source and target MongoDB URIs must be different')
  const source = new MongoClient(sourceUri)
  const target = new MongoClient(targetUri)
  try {
    await Promise.all([source.connect(), target.connect()])
    const sourceDb = source.db()
    const targetDb = target.db()
    console.log(`Copying CRM data: ${sourceDb.databaseName} -> ${targetDb.databaseName}`)
    for (const collectionName of allowedCollections) {
      const documents = await sourceDb.collection(collectionName).find({}).toArray()
      if (!documents.length) {
        console.log(`${collectionName}: 0 documents`)
        continue
      }
      if (collectionName === 'users') {
        for (const document of documents) {
          delete document.passwordResetTokenHash
          delete document.passwordResetExpiresAt
        }
      }
      const result = await targetDb.collection(collectionName).bulkWrite(
        documents.map((document) => ({ replaceOne: { filter: { _id: document._id }, replacement: document, upsert: true } })),
        { ordered: false },
      )
      console.log(`${collectionName}: ${documents.length} copied (${result.upsertedCount} new, ${result.modifiedCount} updated)`)
    }
    console.log('CRM data migration completed. No target documents were deleted.')
  } finally {
    await Promise.allSettled([source.close(), target.close()])
  }
}

migrate().catch((error) => {
  console.error(`CRM data migration failed: ${error.message}`)
  process.exit(1)
})
