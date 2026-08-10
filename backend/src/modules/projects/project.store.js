const Project = require('../../models/Project.model')

const defaultProjects = [
  ['Serene Tower', 'serene-tower', 'Multan', 'Apartments & Commercial', 'Premium vertical living and commercial investment opportunities.'],
  ['Serene Villas', 'serene-villas', 'Multan', 'Residential Villas', 'Modern villas designed for comfortable family living.'],
  ['Ritz Arcade', 'ritz-arcade', 'Multan', 'Commercial', 'High-visibility commercial spaces for businesses and investors.'],
  ['SBD Commercial Avenue', 'sbd-commercial-avenue', 'Multan', 'Commercial', 'A modern commercial destination with flexible investment options.'],
  ['ATC Villas', 'atc-villas', 'Multan', 'Residential Villas', 'Contemporary villas offering comfortable family living and attractive investment potential.'],
  ['Rumanza View Villas', 'rumanza-view-villas', 'Multan', 'Residential Villas', 'Premium villas in a well-connected location with modern amenities and elegant living spaces.'],
  ['ATC Heights', 'atc-heights', 'Multan', 'Apartments & Commercial', 'Modern high-rise apartments and commercial spaces designed for urban living and investment.'],
]

async function seedProjects() {
  const operations = defaultProjects.map(([name, slug, location, type, description]) => ({
    updateOne: {
      filter: { slug },
      update: { $setOnInsert: { name, slug, location, type, description, status: 'active' } },
      upsert: true,
    },
  }))
  await Project.bulkWrite(operations)
}

async function readProjects() {
  return Project.find().sort({ createdAt: 1 })
}

module.exports = { readProjects, seedProjects }
