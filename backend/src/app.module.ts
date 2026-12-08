import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaModule } from "./prisma/prisma.module";
import { UsersModule } from "./users/users.module";
import { TasksModule } from "./tasks/tasks.module";
import { ParticipantsModule } from "./participants/participants.module";
import { SurveysModule } from "./surveys/surveys.module";
import { AppConfigModule } from "./app-config/app-config.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    UsersModule,
    TasksModule,
    ParticipantsModule,
    SurveysModule,
    AppConfigModule,
  ],
})
export class AppModule {}
