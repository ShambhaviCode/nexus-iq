import { Module } from "@nestjs/common";
import { WorkspaceAccessGuard } from "./workspace-access.guard";
import { WorkspaceAccessService } from "./workspace-access.service";
import { WorkspacesController } from "./workspaces.controller";
import { WorkspacesService } from "./workspaces.service";

@Module({
  controllers: [WorkspacesController],
  providers: [WorkspacesService, WorkspaceAccessService, WorkspaceAccessGuard],
  exports: [WorkspaceAccessService, WorkspaceAccessGuard],
})
export class WorkspacesModule {}
