import {
  Conversation,
  ConversationContent,
} from "@/components/ai-elements/conversation.tsx";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message.tsx";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input.tsx";
import { ScrollArea } from "@/components/ui/scroll-area.tsx";
import { AppLayout } from "@/features/core/components/AppLayout";

export const IndexPage = () => {
  return (
    <AppLayout>
      <div className="flex h-[calc(100vh-var(--header-height)-1px)]! flex-col">
        <ScrollArea className="min-h-0 flex-1">
          <div className="mx-auto max-w-5xl">
            <Conversation>
              <ConversationContent>
                <Message from="user">
                  <MessageContent>Hey, how are you?</MessageContent>
                </Message>

                <Message from="assistant">
                  <MessageContent>
                    <MessageResponse>
                      Greeting, I'm fine, thanks! How's your day?
                    </MessageResponse>
                  </MessageContent>
                </Message>
              </ConversationContent>
            </Conversation>
          </div>
        </ScrollArea>

        <div>
          <div className="mx-auto max-w-5xl px-2 pb-2">
            <PromptInput onSubmit={() => {}} multiple>
              <PromptInputBody>
                <PromptInputTextarea />
              </PromptInputBody>
              <PromptInputFooter>
                <PromptInputTools />
                <PromptInputSubmit className="rounded-full" />
              </PromptInputFooter>
            </PromptInput>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};
