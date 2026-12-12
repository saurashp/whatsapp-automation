import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database with dummy data...');

  const ownerPasswordHash = await bcrypt.hash('owner123', 10);
  const staffPasswordHash = await bcrypt.hash('staff123', 10);

  const owner = await prisma.user.upsert({
    where: { email: 'owner@demo.com' },
    update: {},
    create: {
      name: 'Aarav Sharma (Owner)',
      email: 'owner@demo.com',
      passwordHash: ownerPasswordHash,
      role: 'OWNER',
    },
  });

  await prisma.user.upsert({
    where: { email: 'staff@demo.com' },
    update: {},
    create: {
      name: 'Priya Nair (Staff)',
      email: 'staff@demo.com',
      passwordHash: staffPasswordHash,
      role: 'STAFF',
    },
  });

  const contactsData = [
    { name: 'Rohan Verma', phone: '+919876543210', optedOut: false, pendingFee: 4500.0 },
    { name: 'Ananya Iyer', phone: '+919876543211', optedOut: false, pendingFee: 2500.0 },
    { name: 'Vikram Patel', phone: '+919876543212', optedOut: true, pendingFee: 1200.0 }, // Edge case: Opted Out
    { name: 'Retry Test User (999)', phone: '+919000000999', optedOut: false, pendingFee: 3000.0 }, // Edge case: Ends in 999 -> triggers mock 429/503 retries
    { name: 'Meera Kapoor', phone: '+919876543214', optedOut: false, pendingFee: 0.0 },
    { name: 'Kabir Mehta', phone: '+919876543215', optedOut: false, pendingFee: 7800.0 },
    { name: 'Sneha Reddy', phone: '+919876543216', optedOut: false, pendingFee: 1500.0 },
    { name: 'Arjun Malhotra', phone: '+919876543217', optedOut: true, pendingFee: 0.0 }, // Edge case: Opted Out
    { name: 'Divya Joshi', phone: '+919876543218', optedOut: false, pendingFee: 5200.0 },
    { name: 'Siddharth Rao', phone: '+919876543219', optedOut: false, pendingFee: 950.0 },
  ];

  for (const c of contactsData) {
    await prisma.contact.upsert({
      where: { phone: c.phone },
      update: { name: c.name, optedOut: c.optedOut, pendingFee: c.pendingFee },
      create: c,
    });
  }

  const templatesData = [
    {
      name: 'fee_reminder',
      body: 'Hi {{name}}, your fee of ₹{{amount}} is due on {{date}}. Please pay on time.',
      variables: ['name', 'amount', 'date'],
    },
    {
      name: 'booking_reminder',
      body: 'Hello {{name}}, reminder for your upcoming session on {{date}} at {{time}}.',
      variables: ['name', 'date', 'time'],
    },
    {
      name: 'follow_up',
      body: 'Hi {{name}}, just following up regarding {{topic}}. Reply anytime if you need help!',
      variables: ['name', 'topic'],
    },
  ];

  for (const t of templatesData) {
    await prisma.template.upsert({
      where: { name: t.name },
      update: { body: t.body, variables: t.variables },
      create: {
        name: t.name,
        body: t.body,
        variables: t.variables,
        createdBy: owner.id,
      },
    });
  }

  console.log('Seed completed: 2 users, 10 contacts (incl. optedOut & +919000000999), 3 templates.');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
