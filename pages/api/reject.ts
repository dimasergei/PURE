import type { NextApiRequest, NextApiResponse } from 'next';
import { handleOperator } from '../../lib/operator-api';

export const config = { api: { bodyParser: { sizeLimit: '16kb' } }, maxDuration: 30 };
export default function handler(req: NextApiRequest, res: NextApiResponse) { return handleOperator(req, res, 'reject'); }
