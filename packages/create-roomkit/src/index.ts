#!/usr/bin/env node

import { Command } from 'commander';
import prompts from 'prompts';
import { red, green, cyan, bold } from 'kolorist';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface Template {
  name: string;
  display: string;
  color: (str: string) => string;
  description: string;
}

const templates: Template[] = [
  {
    name: 'basic',
    display: 'Basic',
    color: cyan,
    description: 'Simple gateway + worker setup'
  },
  {
    name: 'chat-room',
    display: 'Chat Room',
    color: green,
    description: 'Real-time chat application'
  },
  {
    name: 'game-room',
    display: 'Game Room',
    color: red,
    description: 'Turn-based game template'
  }
];

const program = new Command();

program
  .name('create-roomkit')
  .description('Create a new RoomKit multiplayer project')
  .version('1.0.0')
  .argument('[project-name]', 'Name of the project')
  .option('-t, --template <template>', 'Template to use (basic, chat-room, game-room)')
  .action(async (projectName?: string, options?: { template?: string }) => {
    console.log();
    console.log(bold(cyan('Create RoomKit App')));
    console.log();

    let targetDir = projectName || 'roomkit-project';
    let template = options?.template;

    // Prompt for project name if not provided
    if (!projectName) {
      const result = await prompts({
        type: 'text',
        name: 'projectName',
        message: 'Project name:',
        initial: 'roomkit-project'
      });
      
      if (!result.projectName) {
        console.log(red('✖') + ' Operation cancelled');
        process.exit(1);
      }
      
      targetDir = result.projectName;
    }

    // Prompt for template if not provided
    if (!template) {
      const result = await prompts({
        type: 'select',
        name: 'template',
        message: 'Select a template:',
        choices: templates.map(t => ({
          title: t.color(t.display),
          description: t.description,
          value: t.name
        }))
      });
      
      if (!result.template) {
        console.log(red('✖') + ' Operation cancelled');
        process.exit(1);
      }
      
      template = result.template;
    }

    const root = path.join(process.cwd(), targetDir);

    // Create project directory
    if (fs.existsSync(root)) {
      console.log(red('✖') + ` Directory ${targetDir} already exists`);
      process.exit(1);
    }

    console.log(`\nScaffolding project in ${cyan(root)}...`);
    fs.mkdirSync(root, { recursive: true });

    // Copy template
    const templateDir = path.join(__dirname, '..', 'templates', template!);
    copyDir(templateDir, root);

    // Update package.json with project name
    const pkgPath = path.join(root, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    pkg.name = targetDir;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2));

    console.log(green('✔') + ' Project created successfully!\n');
    console.log('Next steps:\n');
    console.log(`  cd ${bold(targetDir)}`);
    console.log(`  ${bold('npm install')}`);
    console.log(`  ${bold('npm run dev')}`);
    console.log();
  });

program.parse();

function copyDir(src: string, dest: string) {
  if (!fs.existsSync(src)) {
    console.log(red('✖') + ` Template not found: ${src}`);
    process.exit(1);
  }

  fs.mkdirSync(dest, { recursive: true });
  const files = fs.readdirSync(src);

  for (const file of files) {
    const srcFile = path.join(src, file);
    const destFile = path.join(dest, file);
    const stat = fs.statSync(srcFile);

    if (stat.isDirectory()) {
      copyDir(srcFile, destFile);
    } else {
      fs.copyFileSync(srcFile, destFile);
    }
  }
}
