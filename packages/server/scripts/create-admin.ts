import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { uuidv7 } from '../src/shared/id/uuid-v7.js';
import { loadProjectEnv } from './load-env.js';

loadProjectEnv();

interface Args {
  email: string;
  role: 'ADMIN' | 'EDITOR';
}

function parseArgs(argv: string[]): Args {
  let email: string | undefined;
  let role: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--email') {
      email = argv[index + 1];
      index += 1;
    } else if (arg === '--role') {
      role = argv[index + 1];
      index += 1;
    } else {
      throw new Error(`Tham số không hỗ trợ: ${arg}`);
    }
  }
  if (!email || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    throw new Error('Thiếu hoặc sai --email.');
  }
  if (role !== 'ADMIN' && role !== 'EDITOR') {
    throw new Error('--role phải là ADMIN hoặc EDITOR.');
  }
  return { email: email.trim().toLowerCase(), role };
}

function readHiddenPassword(prompt: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return Promise.reject(
      new Error('Cần chạy trong terminal để nhập mật khẩu ẩn.'),
    );
  }
  process.stdout.write(prompt);
  process.stdin.setEncoding('utf8');
  process.stdin.setRawMode(true);
  process.stdin.resume();
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  let value = '';
  const cleanup = () => {
    process.stdin.off('data', onData);
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
  };
  const onData = (chunk: string) => {
    for (const char of chunk) {
      if (char === '\u0003') {
        cleanup();
        process.stdout.write('\n');
        reject(new Error('Đã huỷ.'));
        return;
      }
      if (char === '\r' || char === '\n') {
        cleanup();
        process.stdout.write('\n');
        resolve(value);
        return;
      }
      if (char === '\u007f' || char === '\b') {
        value = value.slice(0, -1);
        continue;
      }
      if (char >= ' ') value += char;
    }
  };
  process.stdin.on('data', onData);
  return promise;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const password = await readHiddenPassword(
    'Mật khẩu mới (tối thiểu 12 ký tự): ',
  );
  if (password.length < 12) {
    throw new Error('Mật khẩu phải dài ít nhất 12 ký tự.');
  }
  const confirmation = await readHiddenPassword('Nhập lại mật khẩu: ');
  if (password !== confirmation) {
    throw new Error('Hai lần nhập mật khẩu không khớp.');
  }
  const passwordHash = await bcrypt.hash(password, 10);
  const prisma = new PrismaClient();
  try {
    const existing = await prisma.adminUser.findFirst({
      where: { email: { equals: args.email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existing) {
      await prisma.$transaction([
        prisma.adminUser.update({
          where: { id: existing.id },
          data: { passwordHash, role: args.role, isActive: true },
        }),
        prisma.adminSession.updateMany({
          where: { adminUserId: existing.id, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);
      console.log(`Đã đặt lại mật khẩu và mở khoá admin ${args.email}.`);
      return;
    }
    await prisma.adminUser.create({
      data: {
        id: uuidv7(),
        email: args.email,
        passwordHash,
        displayName: args.email,
        role: args.role,
        isActive: true,
      },
    });
    console.log(`Đã tạo admin ${args.email} (${args.role}).`);
  } finally {
    await prisma.$disconnect();
  }
}

await main().catch((error: unknown) => {
  console.error(
    `Tạo admin thất bại: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
});
