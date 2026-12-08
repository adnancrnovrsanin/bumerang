"use client";

import type { ReactNode } from "react";
import { Component } from "react";
import { CircleExclamation } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { EmptyState } from "@heroui-pro/react";

type QueryErrorBoundaryProps = {
  title: string;
  description: string;
  resetKey: string;
  onRetry: () => void;
  children: ReactNode;
};

/**
 * Catches errors thrown by Convex queries below it and shows a retry state.
 * The error clears when `resetKey` changes or when the administrator presses retry.
 */
export class QueryErrorBoundary extends Component<QueryErrorBoundaryProps, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: QueryErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl border border-border bg-surface py-4">
          <EmptyState size="sm">
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <CircleExclamation className="text-danger" aria-hidden="true" />
              </EmptyState.Media>
              <EmptyState.Title>{this.props.title}</EmptyState.Title>
              <EmptyState.Description>{this.props.description}</EmptyState.Description>
            </EmptyState.Header>
            <EmptyState.Content>
              <Button
                size="sm"
                variant="outline"
                onPress={() => {
                  this.setState({ hasError: false });
                  this.props.onRetry();
                }}
              >
                Pokušaj ponovo
              </Button>
            </EmptyState.Content>
          </EmptyState>
        </div>
      );
    }
    return this.props.children;
  }
}
