import { Type, type Static } from '@sinclair/typebox';
import { BROWSERS, CONNECTIVITIES, TASK_PROFILES } from '../../domain/task.js';

const BrowserSchema = Type.Union(BROWSERS.map((browser) => Type.Literal(browser)));
const ConnectivitySchema = Type.Union(CONNECTIVITIES.map((value) => Type.Literal(value)));
const ProfileSchema = Type.Union(TASK_PROFILES.map((value) => Type.Literal(value)));
const ViewportSchema = Type.Object({
  width: Type.Integer({ minimum: 1, maximum: 10000 }),
  height: Type.Integer({ minimum: 1, maximum: 10000 })
}, { additionalProperties: false });
const ConnectivityConfigurationSchema = Type.Object({
  profile: ConnectivitySchema
}, { additionalProperties: false });

export const TaskConfigurationSchema = Type.Object({
  browser: Type.Optional(BrowserSchema),
  iterations: Type.Optional(Type.Integer({ minimum: 1, maximum: 20 })),
  profile: Type.Optional(ProfileSchema),
  visualMetrics: Type.Optional(Type.Boolean()),
  har: Type.Optional(Type.Boolean()),
  screenshot: Type.Optional(Type.Boolean()),
  viewport: Type.Optional(ViewportSchema),
  mobile: Type.Optional(Type.Boolean()),
  connectivity: Type.Optional(Type.Union([ConnectivitySchema, ConnectivityConfigurationSchema]))
}, { additionalProperties: false });

export const CreateTaskBodySchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 200 }),
  url: Type.String({ minLength: 1, maxLength: 2048 }),
  wait: Type.Optional(Type.Integer({ minimum: 0, maximum: 86400000 })),
  configuration: Type.Optional(TaskConfigurationSchema)
}, { additionalProperties: false });

export const UpdateTaskBodySchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
  url: Type.Optional(Type.String({ minLength: 1, maxLength: 2048 })),
  wait: Type.Optional(Type.Integer({ minimum: 0, maximum: 86400000 })),
  configuration: Type.Optional(TaskConfigurationSchema)
}, { additionalProperties: false });

export const TaskParamsSchema = Type.Object({
  taskId: Type.String({ minLength: 1 })
});

export const ResultParamsSchema = Type.Object({
  taskId: Type.String({ minLength: 1 }),
  resultId: Type.String({ minLength: 1 })
});

export const ListTasksQuerySchema = Type.Object({
  cursor: Type.Optional(Type.String()),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 20 })),
  search: Type.Optional(Type.String({ maxLength: 200 })),
  lastres: Type.Optional(Type.Boolean()),
  runs: Type.Optional(Type.Boolean())
});

export const ListResultsQuerySchema = Type.Object({
  cursor: Type.Optional(Type.String()),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 20 })),
  status: Type.Optional(Type.Union([
    Type.Literal('queued'),
    Type.Literal('running'),
    Type.Literal('completed'),
    Type.Literal('failed'),
    Type.Literal('cancelled')
  ])),
  from: Type.Optional(Type.String()),
  to: Type.Optional(Type.String()),
  full: Type.Optional(Type.Boolean()),
  runs: Type.Optional(Type.Boolean())
});

export const ResultDetailsQuerySchema = Type.Object({
  runs: Type.Optional(Type.Boolean())
});

export const SitespeedTaskParamsSchema = Type.Object({
  taskId: Type.String({ minLength: 1 })
});

export const SitespeedTaskQuerySchema = Type.Object({
  lastres: Type.Optional(Type.Boolean()),
  runs: Type.Optional(Type.Boolean())
});

export const SitespeedResultsQuerySchema = Type.Object({
  from: Type.Optional(Type.String()),
  to: Type.Optional(Type.String()),
  full: Type.Optional(Type.Boolean()),
  runs: Type.Optional(Type.Boolean())
});

export type CreateTaskBody = Static<typeof CreateTaskBodySchema>;
export type UpdateTaskBody = Static<typeof UpdateTaskBodySchema>;
export type TaskParams = Static<typeof TaskParamsSchema>;
export type ResultParams = Static<typeof ResultParamsSchema>;
export type ListTasksQuery = Static<typeof ListTasksQuerySchema>;
export type ListResultsQuery = Static<typeof ListResultsQuerySchema>;
export type ResultDetailsQuery = Static<typeof ResultDetailsQuerySchema>;
export type SitespeedTaskQuery = Static<typeof SitespeedTaskQuerySchema>;
export type SitespeedResultsQuery = Static<typeof SitespeedResultsQuerySchema>;
