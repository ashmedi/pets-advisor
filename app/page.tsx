import { Chat } from '../components/Chat';

export default function Page() {
  return <Chat testMode={process.env.TEST_MODE === 'true'} />;
}
