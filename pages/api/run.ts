import type { NextApiRequest, NextApiResponse } from 'next';
import { handleOperator } from '../../lib/operator-api';

export const config = { api: { bodyParser: { sizeLimit: '128kb' }, responseLimit: false }, maxDuration: 300 };
export default function handler(req: NextApiRequest, res: NextApiResponse) { return handleOperator(req, res, 'run'); }
